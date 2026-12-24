import type { Express, RequestHandler } from "express";
import { ObjectStorageService, ObjectNotFoundError } from "./objectStorage";
import { ObjectPermission, getObjectAclPolicy } from "./objectAcl";
import { authStorage } from "../auth/storage";
import { isAuthenticated } from "../auth/replitAuth";
import { z } from "zod";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const uploadRequestSchema = z.object({
  name: z.string().min(1).max(255),
  size: z.number().int().positive().max(MAX_UPLOAD_BYTES, "Images must be 10 MB or smaller"),
  // No SVG: it can carry scripts
  contentType: z.enum(
    ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "image/avif"],
    { error: "Only image files can be uploaded" },
  ),
});

/**
 * Optional auth middleware that populates req.user if session exists.
 * Unlike isAuthenticated, this doesn't block unauthenticated requests
 * (needed because some objects may be public).
 */
const optionalAuth: RequestHandler = async (req: any, res, next) => {
  // Check session-based auth
  if (req.session?.userId) {
    try {
      const user = await authStorage.getUser(req.session.userId);
      if (user) {
        req.user = { claims: { sub: user.id } };
      }
    } catch (error) {
      return next(error);
    }
  }
  
  // Check for Firebase Bearer token
  if (!req.user) {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const { verifyFirebaseToken, upsertFirebaseUser, isFirebaseReady } = await import("../auth/firebaseAuth");
        if (isFirebaseReady()) {
          const idToken = authHeader.substring(7);
          const decodedToken = await verifyFirebaseToken(idToken);
          if (decodedToken) {
            const user = await upsertFirebaseUser(decodedToken);
            req.user = { claims: { sub: user.id } };
          }
        }
      } catch (error) {
        // Ignore token errors for optional auth
      }
    }
  }
  
  next();
};

/**
 * Register object storage routes for file uploads.
 *
 * Presigned URL upload flow, for signed-in users and images only:
 * 1. POST /api/uploads/request-url - Get a presigned URL for uploading
 * 2. The client then uploads directly to the presigned URL
 */
export function registerObjectStorageRoutes(app: Express): void {
  const objectStorageService = new ObjectStorageService();

  /**
   * Request a presigned URL for file upload.
   *
   * Request body (JSON):
   * {
   *   "name": "filename.jpg",
   *   "size": 12345,
   *   "contentType": "image/jpeg"
   * }
   *
   * Response:
   * {
   *   "uploadURL": "https://storage.googleapis.com/...",
   *   "objectPath": "/objects/uploads/uuid"
   * }
   *
   * IMPORTANT: The client should NOT send the file to this endpoint.
   * Send JSON metadata only, then upload the file directly to uploadURL.
   */
  app.post("/api/uploads/request-url", isAuthenticated, async (req, res) => {
    try {
      const parseResult = uploadRequestSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ error: parseResult.error.issues[0].message });
      }
      const { name, size, contentType } = parseResult.data;

      const uploadURL = await objectStorageService.getObjectEntityUploadURL(contentType);

      // Extract object path from the presigned URL for later reference
      const objectPath = objectStorageService.normalizeObjectEntityPath(uploadURL);

      res.json({
        uploadURL,
        objectPath,
        // Echo back the metadata for client convenience
        metadata: { name, size, contentType },
      });
    } catch (error) {
      console.error("Error generating upload URL:", error);
      res.status(500).json({ error: "Failed to generate upload URL" });
    }
  });

  /**
   * Get a signed URL for downloading an object.
   *
   * GET /api/objects/signed-url?path=/objects/uploads/uuid
   *
   * Returns a signed URL that the client can use to download directly from GCS.
   * This is faster than proxying through the server.
   * 
   * Access control: 
   * - Public files (visibility=public): accessible by anyone
   * - Files without ACL policy: require authentication
   * - Private files (visibility=private): require authentication + ACL check
   */
  app.get("/api/objects/signed-url", optionalAuth, async (req: any, res) => {
    try {
      const objectPath = req.query.path;
      if (typeof objectPath !== "string" || !objectPath) {
        return res.status(400).json({ error: "Missing required query parameter: path" });
      }

      const objectFile = await objectStorageService.getObjectEntityFile(objectPath);
      const aclPolicy = await getObjectAclPolicy(objectFile);
      const userId = req.user?.claims?.sub;
      
      const isExplicitlyPublic = aclPolicy?.visibility === "public";
      
      if (!isExplicitlyPublic) {
        if (!userId) {
          res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
          return res.status(401).json({ error: "Authentication required" });
        }
        
        if (aclPolicy?.visibility === "private") {
          const canAccess = await objectStorageService.canAccessObjectEntity({
            userId,
            objectFile,
            requestedPermission: ObjectPermission.READ,
          });
          
          if (!canAccess) {
            res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
            return res.status(403).json({ error: "Access denied" });
          }
        }
      }

      const signedUrl = await objectStorageService.getSignedUrlForFile(objectFile);
      res.json({ url: signedUrl });
    } catch (error) {
      console.error("Error generating signed URL:", error);
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      if (error instanceof ObjectNotFoundError) {
        return res.status(404).json({ error: "Object not found" });
      }
      return res.status(500).json({ error: "Failed to generate signed URL" });
    }
  });

  // Profile pictures saved by older versions point at this path
  app.get("/api/storage/public/*", (req, res) => {
    const objectPath = (req.params as Record<string, string>)[0].replace(/^\/+/, "");
    if (!/^objects\/uploads\/[\w-]+$/.test(objectPath)) {
      return res.status(404).json({ error: "Object not found" });
    }
    res.redirect(302, `/${objectPath}`);
  });

  /**
   * Serve uploaded objects via redirect to signed URL.
   *
   * GET /objects/:objectPath(*)
   *
   * This redirects to a signed URL for faster downloads directly from GCS.
   * 
   * Access control: 
   * - Public files (visibility=public): accessible by anyone
   * - Files without ACL policy: require authentication
   * - Private files (visibility=private): require authentication + ACL check
   */
  app.get("/objects/:objectPath(*)", optionalAuth, async (req: any, res) => {
    try {
      const objectFile = await objectStorageService.getObjectEntityFile(req.path);
      const aclPolicy = await getObjectAclPolicy(objectFile);
      const userId = req.user?.claims?.sub;
      
      const isExplicitlyPublic = aclPolicy?.visibility === "public";
      
      if (!isExplicitlyPublic) {
        if (!userId) {
          res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
          return res.status(401).json({ error: "Authentication required" });
        }
        
        if (aclPolicy?.visibility === "private") {
          const canAccess = await objectStorageService.canAccessObjectEntity({
            userId,
            objectFile,
            requestedPermission: ObjectPermission.READ,
          });
          
          if (!canAccess) {
            res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
            return res.status(403).json({ error: "Access denied" });
          }
        }
      }

      const signedUrl = await objectStorageService.getSignedUrlForFile(objectFile);
      res.redirect(302, signedUrl);
    } catch (error) {
      console.error("Error serving object:", error);
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      if (error instanceof ObjectNotFoundError) {
        return res.status(404).json({ error: "Object not found" });
      }
      return res.status(500).json({ error: "Failed to serve object" });
    }
  });
}

