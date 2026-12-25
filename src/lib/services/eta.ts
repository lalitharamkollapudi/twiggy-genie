import { cleanEnvValue } from "@/lib/utils";

export interface EtaInput {
  avgPrepMinutes: number;
  distanceKm: number;
  kitchenLoad?: number;
  itemCount?: number;
}

export interface EtaEstimate {
  prepMinutes: number;
  travelMinutes: number;
  totalMinutes: number;
  estimatedDeliveryAt: Date;
}

export function getSimSpeed(): number {
  const raw = cleanEnvValue(process.env.SIM_SPEED);
  const parsed = Number(raw);
  if (!raw || !Number.isFinite(parsed) || parsed <= 0) {
    return 1;
  }
  return parsed;
}

export function estimateDeliveryEta(input: EtaInput, now = new Date()): EtaEstimate {
  const kitchenLoad = Math.max(0.75, Math.min(2.0, input.kitchenLoad ?? 1.0));
  const itemCount = Math.max(1, input.itemCount ?? 1);
  const extraItemPrep = Math.max(0, itemCount - 2) * 2;
  const prepMinutes = Math.round(input.avgPrepMinutes * kitchenLoad + extraItemPrep);
  const travelMinutes = Math.max(8, Math.round(input.distanceKm * 4.5 + 6));
  const totalMinutes = prepMinutes + travelMinutes;

  return {
    prepMinutes,
    travelMinutes,
    totalMinutes,
    estimatedDeliveryAt: new Date(now.getTime() + totalMinutes * 60_000),
  };
}
