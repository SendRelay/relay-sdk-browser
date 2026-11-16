# Changelog

## 1.13.0 — 2026-11-16

- Errands: the `STAGE_FAILED` event (`StageFailedEvent`: which stop did not get done and why, and where the task goes on), and `APPROVAL_REQUESTED` / `APPROVAL_RESOLVED` (`ApprovalRequestedEvent`, `ApprovalResolvedEvent` with a `RealtimeApproval`): the rider asks you something, such as swapping an item that is out of stock. Answer from your backend with a server SDK (`tasks.decideApproval`). See [errands](https://docs.sendrelay.com.ng/errands).
- `createTaskTracker` state gains `approval`: the rider's open question, cleared once it is answered, times out or the task ends. A failed stop moves `currentStageIndex` on without changing the status.

## 1.12.0 — 2026-11-15

- Pooled delivery: the `TASK_POOLING_GROUPED` (final price, `sharedWith`, planned times) and `TASK_POOLING_SOLO` events, and `stopsBefore` on location updates: how many stops the rider makes before this delivery's next one. A pooled delivery's ETA comes only when its own stop is next. See [pooled delivery](https://docs.sendrelay.com.ng/concepts/pooled-delivery).
- `createTaskTracker` state gains `pooling` (`TrackedPooling`: grouped or alone, with the price) and `stopsBefore`; the ETA is cleared while another stop is first. Seed it with `initial.stopsBefore` from `task.window.stopsBefore`.
- `TaskCreatedEvent.taskType` includes `POOLED_DELIVERY`.

## 1.11.0 — 2026-11-14

- `PresenceVehicleType` no longer includes `BIKE`; motorcycles are always `MOTORCYCLE`.

## 1.10.0 — 2026-11-09

- Task events carry `revision` (the task's revision after the event, as on webhooks). The client delivers each task's events in order and once: a frame at or below the last revision it delivered for that task is dropped. Location updates and frames without a revision are always delivered. `revision` is on every task event type.
- `requirements` on `PresenceResponse` (`PresenceRequirements`, `PresenceEquipment`): when your backend asks for presence for a job (`taskType`), only riders who could take it are counted, and this says what they have.

## 1.9.0 — 2026-11-08

- New realtime events: `STAGE_ARRIVED` (the rider reached a stop), `TASK_DETAILS_UPDATED` (notes, instructions or a stop contact changed) and, for tasks created with `dispatch.onRiderCancel: 'FIND_ANOTHER'`, `TASK_RIDER_UNASSIGNED`.
- `createTaskTracker` moves a task back to `PENDING` and clears the rider and ETA on `TASK_RIDER_UNASSIGNED`, and records the other two in `events`.

## 1.8.0 — 2026-11-03

- Keep looking for a rider and scheduled pickups ([dispatch strategies](https://docs.sendrelay.com.ng/tasks/keep-looking-and-scheduling)).
- `TASK_DISPATCH_STARTED`, `TASK_SEARCHING` and `TASK_RIDERS_NEARBY` events. The tracker reports `SCHEDULED` and `SEARCHING` and keeps `searchExpiresAt` to count down to (seed it with `initial.searchExpiresAt`).
- A task status this version doesn't know is kept as its raw string (`TrackedTaskStatus` now says so) and counts as not finished. SendRelay will add statuses for tasks that keep searching for a rider.

## 1.7.0 — 2026-10-29

- `createTaskTracker`: one store with a task's status, rider position, live ETA and connection state. The React, Vue, Svelte and React Native packages are built on it.
- Generates a `deviceId` when you don't pass one.
- Runs the shared SDK conformance suite.
- From this release the SendRelay app SDKs share one version.
