# Northgate clinics

Bookings, records and insurance claims for the clinics of the Northgate group.
Next.js 16 and SQLite. The database is in memory and filled at start-up with
sample data.

- Each clinic has its own patients, doctors and reception. Clinics do not share records.
- Patients book a free slot, up to three at a time, move their appointments and follow their claims. They can withdraw a claim; the reception decides on it.
- Doctors write prescriptions.
- Lists show 50 people at most.
- The laboratory posts results to `/api/lab/results`, signed with `LAB_SECRET` in `x-lab-signature`. A patient reads a result with the code on the paper slip.
- `POST /api/jobs/notify` tells the booking system of each clinic what is new.

```sh
npm install
npm run build
npm start
```

Sample accounts, all with the password `northgate`: `reception1@northgate.example`,
`doctor1@northgate.example` and `patient1@mail.example`, and the same with other
numbers. Clinic 1 has the odd numbers, clinic 2 the even ones.

| Variable | |
|---|---|
| `SESSION_SECRET` | signs the session cookie |
| `JOB_KEY` | what the scheduler sends in `x-job-key` |
| `LAB_SECRET` | shared with the laboratory |
| `GUARD_MODE` | `block` or `monitor` (default) |
| `PENGESA_RULES` | JSON, the rules turned on by name |
