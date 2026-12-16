import { describe, it, expect, afterAll } from "vitest";
import { getDatabaseTime } from "./health.repository";
import { closeDb } from "../../../tests/helpers/db";

afterAll(closeDb);

describe("health repository (integration)", () => {
  it("gets a real timestamp from PostgreSQL", async () => {
    const time = await getDatabaseTime();
    expect(time).toBeInstanceOf(Date);
  });
});
