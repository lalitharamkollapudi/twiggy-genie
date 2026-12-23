import { SignJWT, jwtVerify } from "jose";
import { cleanEnvValue } from "@/lib/utils";
import { signSessionToken, type SessionPayload } from "./session";

const CONFIRMATION_TTL_SECONDS = 60 * 10; // 10 minutes

export interface ConfirmationTokenPayload {
  kind: "order_confirmation";
  userId: string;
  cartFingerprint: string;
  totalPaise: number;
  restaurantId: string;
}

function getSecretKey(): Uint8Array {
  const secret = cleanEnvValue(process.env.AUTH_SECRET);
  if (secret && secret.length >= 16) {
    return new TextEncoder().encode(secret);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET must be set (min 16 characters) in production.");
  }
  return new TextEncoder().encode("twiggy-genie-dev-only-secret-change-me");
}

export async function signConfirmationToken(
  payload: Omit<ConfirmationTokenPayload, "kind">,
): Promise<string> {
  return new SignJWT({
    kind: "order_confirmation",
    ...payload,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${CONFIRMATION_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifyConfirmationToken(
  token: string,
): Promise<ConfirmationTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      payload.kind !== "order_confirmation" ||
      typeof payload.userId !== "string" ||
      typeof payload.cartFingerprint !== "string" ||
      typeof payload.totalPaise !== "number" ||
      typeof payload.restaurantId !== "string"
    ) {
      return null;
    }
    return {
      kind: "order_confirmation",
      userId: payload.userId,
      cartFingerprint: payload.cartFingerprint,
      totalPaise: payload.totalPaise,
      restaurantId: payload.restaurantId,
    };
  } catch {
    return null;
  }
}

export async function issueEvalBearerToken(user: {
  id: string;
  email: string;
  name: string;
}): Promise<string> {
  const payload: SessionPayload = {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: "eval",
  };
  return signSessionToken(payload);
}
