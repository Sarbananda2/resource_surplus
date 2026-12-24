# Volunteer Teams

Each NGO builds its own team of volunteers (called *delivery agents* in the code) who collect and deliver items for it. There is no shared pool: an agent belongs to one NGO at a time, and the NGO assigns every task.

An NGO needs at least one approved, available volunteer before it can accept an item.

## For NGOs

### Invite volunteers

In the **Team** tab, click **Create Link**. If you have no links yet, **Get Started** walks you through it and offers a ready-made email and WhatsApp message.

| Option | Meaning |
|--------|---------|
| Label | A name for your own use, such as "Weekend volunteers" |
| Max uses | How many people can join with this link. Empty means unlimited |
| Expires in days | Empty means never. Links made with **Get Started** expire after 30 days |

Copy the link and send it to your volunteers. They can also type in the code, such as `ABC-1A2B3C4D5E`.

A link stops working when it expires, reaches its limit, or is switched off. You can switch it on again at any time. People who already joined are not affected.

### Review applications

New volunteers appear under **Pending Approval**. Click **View Details** to see their name, phone, area, transport, capacity and hours, then **Approve** or **Reject**.

You can add feedback when you reject someone, and they will see it. They can apply again with any working link, including the same one.

### Assign tasks

- **When you accept an item**, choose the volunteer who will collect it. This is required.
- **If a task loses its volunteer**, it shows as *Unassigned* in the **Tasks** tab. Click **Assign** and choose someone else.
- **To give a task to another volunteer**, click **Reassign**. If the item has already been collected, the first volunteer has to hand it over; the pickup photo is kept.

Only approved volunteers who are marked as available can be chosen.

### Remove a volunteer

In **Your Team**, click the remove button next to the volunteer and confirm. Tasks they have not started become *Unassigned*. While they are carrying an item, they cannot be removed: wait for the delivery, or reassign the task first. Afterwards, the person can join another NGO, or apply to yours again.

## For delivery agents

### Join an NGO

1. Open the invite link, and sign in or create an account.
2. Fill in where you work, how you travel and how much you can carry.
3. Wait for approval. The page checks for a decision by itself.

If you already have an agent account without an NGO, enter the invite code on your status page instead. To switch to another NGO, leave your current one first.

| Status | Meaning |
|--------|---------|
| Not affiliated | Enter an invite code to join an NGO |
| Pending | The NGO is reviewing your application |
| Approved | You can be given tasks |
| Rejected | The NGO said no. Read its feedback, and join again with an invite code if you like |

### Do a task

Your NGO gives you tasks. You do not need to accept them, and cannot claim or decline them; talk to your NGO if you cannot do one.

1. In **Active**, click **Start Pickup** and take a photo when you collect the item.
2. Click **Mark Delivered** and take a photo at the warehouse.

If you cannot take new tasks for a while, mark yourself as unavailable in your profile.

### Leave an NGO

Click **Leave** at the bottom of your dashboard. Tasks you have not started go back to the NGO.

You cannot leave while you are carrying an item. Deliver it first, or ask your NGO to give the task to somebody else.

## What happens to tasks

| Event | Tasks not collected yet | While carrying an item |
|-------|-------------------------|------------------------|
| Agent leaves | Back to *Unassigned* | Refused |
| NGO removes the agent | Back to *Unassigned* | Refused |
| NGO rejects the agent | Back to *Unassigned* | Refused |
| NGO reassigns the task | Moves to the other volunteer | Moves to the other volunteer |

## Privacy

- A volunteer's phone number and profile are shown to their own NGO only.
- **Donors see the volunteer's display name** in the item's details, but no other details.
- Agents see an item's pickup area and description, but not who the donor is.
- Feedback on a rejected application is shown to that person only.

## API

All routes need a signed-in user with the right role, except the first.

| Route | What it does |
|-------|--------------|
| `GET /api/invite/:code` | Checks a code (*public*). Returns `valid`, `ngoName`, `ngoId`, `linkId` |
| `GET`, `POST /api/ngo/invite-links` | Lists or creates links. `POST` takes `label`, `maxUses`, `expiresInDays`, all optional |
| `PATCH /api/ngo/invite-links/:id` | Switches a link on or off: `{ "isActive": false }` |
| `GET /api/ngo/volunteers` | Everyone who applied or joined |
| `GET /api/ngo/volunteers/available` | Approved and available volunteers |
| `POST /api/ngo/volunteers/:id/approve` | Approves |
| `POST /api/ngo/volunteers/:id/reject` | Rejects, with optional `notes` |
| `DELETE /api/ngo/volunteers/:id` | Removes from the team. `409` while carrying an item, as for rejecting and leaving |
| `GET /api/ngo/tasks` | The NGO's tasks |
| `POST /api/ngo/tasks/:id/assign` | Assigns or reassigns a task that is not finished: `{ "agentProfileId": "..." }` |
| `POST /api/delivery-agent/register-with-invite` | Joins with `inviteCode`, plus optional `operatingArea`, `transportType`, `loadCapacity` |
| `PATCH /api/delivery-agent/join-ngo` | Joins with an existing agent account: `{ "inviteLinkId": "..." }` |
| `PATCH /api/delivery-agent/profile` | Changes transport, capacity, area, hours and availability |
| `POST /api/delivery-agent/leave-ngo` | Leaves the NGO |

`POST /api/delivery/tasks/:id/accept` still exists for old clients, but always answers that agents cannot claim tasks.

## Database

| Table | Fields |
|-------|--------|
| `delivery_agent_profiles` | `affiliatedNgoId` (empty without an NGO), `approvalStatus` (`pending`, `approved`, `rejected`), `rejectionNotes`, `isAvailable` |
| `ngo_invite_links` | `code`, `label`, `maxUses`, `usedCount`, `expiresAt`, `isActive` |
| `delivery_tasks` | `deliveryAgentProfileId`, `assignmentType` (`ngo_assigned` or `unassigned`), `status` |

`visibilityPreference` and the `self_claimed` assignment type are left over from an earlier version, in which agents could claim tasks. Nothing uses them any more.

An invite is used up in a single database update, so a link for one person cannot be used by two people at the same moment.
