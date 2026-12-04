import type { BaseEntity } from "@/domain/entities";
import { nowIso } from "@/lib/dates";
import { uuid } from "@/lib/uuid";
import type { NewEntity } from "./repositories";

/** Заповнює службові поля сутності: id, userId, createdAt, updatedAt. */
export function stamp<T>(userId: string, input: NewEntity<T>, existing?: BaseEntity): T {
  const now = nowIso();
  return {
    ...input,
    id: input.id ?? existing?.id ?? uuid(),
    userId,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  } as T;
}
