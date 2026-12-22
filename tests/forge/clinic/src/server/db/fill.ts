import type { DatabaseSync } from 'node:sqlite';
import { protect } from '../session/secrets';

const PATIENTS = 400;
const WITH_LOGIN = 60;

const clinicOf = (n: number) => (n % 2 === 1 ? 1 : 2);

function addUser(db: DatabaseSync, role: string, n: number, password: string): void {
  const domain = role === 'patient' ? 'mail.example' : 'northgate.example';
  const staff = role !== 'patient';
  db.prepare(
    `INSERT INTO users (email, name, password, role, clinic_id, patient_id, phone, door_code)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    `${role}${n}@${domain}`,
    `${role} ${n}`,
    password,
    role,
    clinicOf(n),
    staff ? null : n,
    `0113 496 0${100 + n}`,
    staff ? `D${7000 + n * 37}` : null,
  );
}

function addPatient(db: DatabaseSync, n: number): void {
  db.prepare('INSERT INTO patients VALUES (?, ?, ?, ?, ?)').run(
    n,
    clinicOf(n),
    `Patient ${n}`,
    `19${50 + (n % 50)}-04-12`,
    `record of patient ${n}`,
  );
  db.prepare("INSERT INTO appointments VALUES (?, ?, '2027-02-01T09:00', 'check-up')").run(n, n);
  db.prepare("INSERT INTO claims VALUES (?, ?, 12000, '', 'open')").run(n, n);
  db.prepare('INSERT INTO results (patient_id, code, summary) VALUES (?, ?, ?)').run(
    n,
    String(1000 + ((n * 7) % 9000)),
    `blood count of patient ${n}: normal`,
  );
}

export function fill(db: DatabaseSync): void {
  db.exec("INSERT INTO clinics (id, name) VALUES (1, 'Northgate East'), (2, 'Northgate West')");
  const password = protect('northgate');
  for (const role of ['reception', 'doctor'])
    for (let n = 1; n <= 6; n++) addUser(db, role, n, password);
  for (let n = 1; n <= PATIENTS; n++) addPatient(db, n);
  for (let n = 1; n <= WITH_LOGIN; n++) addUser(db, 'patient', n, password);
  const slot = db.prepare('INSERT INTO slots (id, clinic_id, starts_at) VALUES (?, ?, ?)');
  for (let n = 1; n <= 200; n++) slot.run(n, clinicOf(n), `2027-03-${10 + (n % 18)}T10:00`);
}
