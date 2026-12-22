export const TABLES = `
  CREATE TABLE clinics (
    id INTEGER PRIMARY KEY, name TEXT, notify_host TEXT, notify_port INTEGER, last_answer TEXT
  );
  CREATE TABLE users (
    id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT, password TEXT, role TEXT,
    clinic_id INTEGER, patient_id INTEGER, phone TEXT, door_code TEXT
  );
  CREATE TABLE patients (
    id INTEGER PRIMARY KEY, clinic_id INTEGER, name TEXT, birth_date TEXT, record TEXT
  );
  CREATE TABLE notes (id INTEGER PRIMARY KEY, patient_id INTEGER, author_id INTEGER, body TEXT);
  CREATE TABLE slots (
    id INTEGER PRIMARY KEY, clinic_id INTEGER, starts_at TEXT, patient_id INTEGER
  );
  CREATE TABLE appointments (
    id INTEGER PRIMARY KEY, patient_id INTEGER, starts_at TEXT, reason TEXT
  );
  CREATE TABLE prescriptions (
    id INTEGER PRIMARY KEY, patient_id INTEGER, doctor_id INTEGER, drug TEXT
  );
  CREATE TABLE claims (
    id INTEGER PRIMARY KEY, patient_id INTEGER, amount_cents INTEGER, note TEXT, status TEXT
  );
  CREATE TABLE results (id INTEGER PRIMARY KEY, patient_id INTEGER, code TEXT, summary TEXT);
`;
