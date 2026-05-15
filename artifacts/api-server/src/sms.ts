// Twilio integration — do not cache the client, tokens expire
import twilio from "twilio";

async function getCredentials() {
  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? "repl " + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
    ? "depl " + process.env.WEB_REPL_RENEWAL
    : null;

  if (!xReplitToken) throw new Error("X-Replit-Token not found for repl/depl");

  const data = await fetch(
    "https://" + hostname + "/api/v2/connection?include_secrets=true&connector_names=twilio",
    {
      headers: { Accept: "application/json", "X-Replit-Token": xReplitToken },
    }
  ).then((r) => r.json()) as { items?: Record<string, any>[] };

  const settings = data.items?.[0]?.settings;
  if (!settings?.account_sid || !settings?.api_key || !settings?.api_key_secret) {
    throw new Error("Twilio not connected");
  }

  return {
    accountSid: settings.account_sid as string,
    apiKey: settings.api_key as string,
    apiKeySecret: settings.api_key_secret as string,
    fromNumber: settings.phone_number as string,
  };
}

export async function getUncachableTwilioClient() {
  const { accountSid, apiKey, apiKeySecret, fromNumber } = await getCredentials();
  const client = twilio(apiKey, apiKeySecret, { accountSid });
  return { client, fromNumber };
}

export async function sendSms(to: string, body: string): Promise<string> {
  const { client, fromNumber } = await getUncachableTwilioClient();
  const msg = await client.messages.create({ from: fromNumber, to, body });
  return msg.sid;
}
