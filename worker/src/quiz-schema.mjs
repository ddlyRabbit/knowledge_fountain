// Additive quiz storage schema; also imported by the offline SQL publisher.
export const QUIZ_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS private_quiz_packs (
    course TEXT NOT NULL, revision TEXT NOT NULL, payload TEXT NOT NULL,
    updated INTEGER NOT NULL, PRIMARY KEY(course,revision)
  )`,
  // Operator staging only; activation SQL checks every source day against
  // the reviewed manifest before making a private pack visible.
  `CREATE TABLE IF NOT EXISTS private_quiz_import_guards (
    course TEXT NOT NULL, pack_revision TEXT NOT NULL, day INTEGER NOT NULL,
    payload TEXT NOT NULL, snapshot TEXT NOT NULL, PRIMARY KEY(course,pack_revision,day)
  )`,
  `CREATE TABLE IF NOT EXISTS quiz_day_revisions (
    course TEXT NOT NULL, day INTEGER NOT NULL, revision TEXT NOT NULL,
    payload TEXT NOT NULL, PRIMARY KEY(course,day,revision)
  )`,
  `CREATE TABLE IF NOT EXISTS quiz_attempts (
    uid INTEGER NOT NULL, course TEXT NOT NULL, id TEXT NOT NULL,
    day INTEGER NOT NULL, day_id TEXT NOT NULL, revision TEXT NOT NULL,
    started INTEGER NOT NULL, submitted INTEGER NOT NULL, received INTEGER NOT NULL,
    answers TEXT NOT NULL, correct INTEGER NOT NULL, total INTEGER NOT NULL,
    PRIMARY KEY(uid,course,id)
  )`,
  "CREATE INDEX IF NOT EXISTS quiz_attempt_rate ON quiz_attempts(uid,received)",
];
