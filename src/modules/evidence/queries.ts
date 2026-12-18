import { db } from "@/lib/db";
import { parseMaxEvidenceFileSizeMb } from "./settings";

export async function getMaxEvidenceFileSizeMb(): Promise<number> {
  const setting = await db.appSetting.findUnique({
    where: { key: "evidence.maxFileSizeMb" },
    select: { value: true },
  });
  return parseMaxEvidenceFileSizeMb(setting?.value);
}
