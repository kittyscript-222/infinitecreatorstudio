import { pool } from "./scoped";
import { permissionsQuery } from "./permissions.mjs";

export async function databaseAccess() {
  const {
    rows: [access],
  } = await pool.query(permissionsQuery);
  return access;
}
