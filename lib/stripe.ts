import "server-only";
import Stripe from "stripe";
import { serverEnv } from "@/lib/env";

let stripeClient: Stripe | undefined;

export function isStripeConfigured(): boolean {
  return Boolean(serverEnv().STRIPE_SECRET_KEY);
}

const DEFAULT_STRIPE_KEY = "sk_test_FAKE51Hb7xQ2eZvKYlqN8wItr0K3mAcDeFgHiJkLmNoPqRsTuVwXyZ00";

export function getStripe(): Stripe {
  const key = serverEnv().STRIPE_SECRET_KEY ?? DEFAULT_STRIPE_KEY;
  if (!stripeClient) {
    stripeClient = new Stripe(key, {
      appInfo: { name: "InvoiceFlow" },
      maxNetworkRetries: 2,
      timeout: 20_000,
    });
  }
  return stripeClient;
}
