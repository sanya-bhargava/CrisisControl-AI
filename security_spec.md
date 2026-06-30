# Security Specification: CrisisControlAI Firestore Security Rules

This security specification outlines the data invariants, threat model payloads, and test conditions designed to defend the CrisisControlAI Firestore database against unauthorized access, integrity violations, and Denial of Wallet attacks.

## 1. Data Invariants

1. **Strict Ownership Boundaries**: 
   - A user's profile document `/users/{userId}` can only be read, created, updated, or deleted if the requesting user's UID exactly matches the document ID `{userId}`.
   - A user's tasks `/users/{userId}/tasks/{taskId}` can only be accessed (read or written) if the requesting user's UID exactly matches `{userId}`.

2. **Schema & Type Integrity**:
   - `UserProfile`: `cognitiveLoadScore` must be a valid integer.
   - `Task`: `priority` must be a string restricted to `"high"`, `"medium"`, or `"low"`. `status` must be restricted to `"pending"` or `"completed"`.

3. **Temporal Sanity**:
   - Automated creation and modification fields must be safeguarded.

---

## 2. The "Dirty Dozen" Payloads (Threat Vectors)

These payloads are designed to challenge and bypass standard loose security rules.

### Payload 1: External User Profile Write (Identity Spoofing)
An attacker attempts to write to `/users/victim_user_123` with their own auth token (`request.auth.uid = "attacker_789"`).

### Payload 2: External User Task Read (Identity Spoofing)
An attacker attempts to read `/users/victim_user_123/tasks/task_abc` while authenticated as `"attacker_789"`.

### Payload 3: Untrusted User Role Injection
A user tries to elevate their status by setting `accountStatus` to `"System Admin"` or `"Developer"` upon creation.

### Payload 4: Arbitrary Custom Attribute (Ghost Fields / Shadow Fields)
A user tries to set arbitrary fields on a Task document, such as `isVerified: true` or `debugMasterMode: true` to bypass business restrictions.

### Payload 5: Task Priority Value Poisoning
A user tries to set the task priority to a non-enum string or a huge payload (e.g., `priority: "ultra-extreme-emergency-payload-to-overflow"`).

### Payload 6: Task Status Value Poisoning
A user tries to set the status to an invalid state, e.g., `status: "archived_by_admin"`.

### Payload 7: Task Identifier Mismatch (ID Spoofing)
A user creates a task under `/users/user_abc/tasks/task_123` but puts `id: "task_999"` inside the payload to create orphaned or mismatched data.

### Payload 8: Integer Range Poisoning (Cognitive Load)
A user tries to set `cognitiveLoadScore` to a negative number or a massive float value (e.g., `-999` or `12345.67`) on `/users/{userId}`.

### Payload 9: Denial of Wallet - Huge String Insertion
An attacker attempts to write a 1MB string into the `title` or `rawContext` field.

### Payload 10: Task Category Hijack
A user tries to write a `taskCategory` that doesn't belong to the permitted categories (`"HOMEWORK_SUBMISSION"`, `"ACADEMIC_EXAM"`, `"DEFAULT"`).

### Payload 11: Cross-user Task Relocation
An attacker attempts to update a Task document under `/users/victim_user/tasks/task_abc` by changing the parent/owner reference (if any exists).

### Payload 12: Unauthenticated Write Attempt
A completely unauthenticated request tries to query or write to any resource.

---

## 3. The Security Test Cases

The security rules defined in `firestore.rules` must reject all of the above payloads with a `PERMISSION_DENIED` status.
