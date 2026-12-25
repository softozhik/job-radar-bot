import "dotenv/config";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;

export function isTelegramConfigured(): boolean {
  return Boolean(BOT_TOKEN && CHAT_ID);
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export async function sendTelegramAlert(
  htmlMessage: string,
  marketUrl?: string,
): Promise<boolean> {
  if (!BOT_TOKEN || !CHAT_ID) return false;

  const body: Record<string, unknown> = {
    chat_id: CHAT_ID,
    text: htmlMessage,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  };

  if (marketUrl) {
    body.reply_markup = {
      inline_keyboard: [[{ text: "🔗 Open Task", url: marketUrl }]],
    };
  }

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15_000),
        },
      );

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Telegram API error ${response.status}: ${errorText}`);
      }

      return true;
    } catch (error) {
      console.warn(`Telegram attempt ${attempt}/3 failed:`, error);
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  }

  console.error("Failed to send Telegram alert after 3 attempts.");
  return false;
}