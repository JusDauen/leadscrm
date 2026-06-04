// SendGrid integration via Replit connectors — do not cache the client, tokens expire
import sgMail from "@sendgrid/mail";

async function getCredentials(): Promise<{ apiKey: string; fromEmail: string }> {
  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? "repl " + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
    ? "depl " + process.env.WEB_REPL_RENEWAL
    : null;

  if (!xReplitToken) throw new Error("X-Replit-Token not found for repl/depl");

  const data = await fetch(
    "https://" + hostname + "/api/v2/connection?include_secrets=true&connector_names=sendgrid",
    {
      headers: { Accept: "application/json", "X-Replit-Token": xReplitToken },
    }
  ).then((r) => r.json()) as { items?: Record<string, any>[] };

  const settings = data.items?.[0]?.settings;
  if (!settings?.api_key) throw new Error("SendGrid not connected");

  return {
    apiKey: settings.api_key,
    fromEmail: settings.from_email ?? "noreply@tomlinsonleads.com",
  };
}

// Adapter that mirrors the Resend client interface used throughout emails.ts
function createAdapter(apiKey: string) {
  sgMail.setApiKey(apiKey);
  return {
    emails: {
      send: async (msg: {
        from: string;
        to: string[];
        replyTo?: string;
        subject: string;
        html: string;
      }) => {
        try {
          const [response] = await sgMail.send({
            to: msg.to,
            from: msg.from,
            subject: msg.subject,
            html: msg.html,
            ...(msg.replyTo ? { replyTo: msg.replyTo } : {}),
          });
          const messageId = (response.headers?.["x-message-id"] as string) ?? "";
          return { data: { id: messageId }, error: null };
        } catch (err: any) {
          const message =
            err?.response?.body?.errors?.[0]?.message ?? err?.message ?? "SendGrid error";
          return { data: null, error: { message } };
        }
      },
    },
  };
}

export async function getUncachableResendClient() {
  const { apiKey, fromEmail } = await getCredentials();
  return { client: createAdapter(apiKey), fromEmail };
}
