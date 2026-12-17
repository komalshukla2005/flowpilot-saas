export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  actionUrl?: string;
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<{ delivered: boolean; mode: string }>;
}

class ConsoleMockEmailProvider implements EmailProvider {
  async send(message: EmailMessage) {
    console.log("========================================");
    console.log("[FlowPilot Mock Email]");
    console.log(`To:      ${message.to}`);
    console.log(`Subject: ${message.subject}`);
    console.log(`Body:\n${message.text}`);
    if (message.actionUrl) {
      console.log(`Action URL: ${message.actionUrl}`);
    }
    console.log("========================================");
    return { delivered: true, mode: "mock-console" };
  }
}

export const emailService: EmailProvider = new ConsoleMockEmailProvider();
