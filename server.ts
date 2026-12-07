      });
    }
  }
);


function decodeEmailBody(data?: string | null): string {
  if (!data) return '';

  return Buffer.from(
    data.replace(/-/g, '+').replace(/_/g, '/'),
    'base64'
  ).toString('utf8');
}

function findBody(part: any, mimeType: string): string {
  if (!part) return '';

  if (
    part.mimeType === mimeType &&
    part.body?.data
  ) {
    return decodeEmailBody(part.body.data);
  }

  for (const child of part.parts || []) {
    const found = findBody(child, mimeType);
    if (found) return found;
  }

  return '';
}

app.get(
  '/api/gmail/read/:id',
  requireGmailLogin,
  async (req, res) => {
    try {
      const email = (req as any).gmailEmail;
      const id = String(req.params.id || '');

      if (!id) {
        return res.status(400).json({
          success: false,
          error: 'Email ID is required.',
        });
      }

      const gmail = await getGmailClient(email);

      const result = await gmail.users.messages.get({
        userId: 'me',
        id,
        format: 'full',
      });

      const payload = result.data.payload;
      const headers = payload?.headers || [];

      const header = (name: string) =>
        headers.find(
          h => h.name?.toLowerCase() === name.toLowerCase()
        )?.value || '';

      const htmlBody = findBody(payload, 'text/html');
      const textBody =
        findBody(payload, 'text/plain') ||
        result.data.snippet ||
        '';

      res.json({
        success: true,
        email: {
          id,
          threadId: result.data.threadId,
          from: header('From'),
          to: header('To'),
          subject: header('Subject'),
          date: header('Date'),
          body: textBody.slice(0, 30000),
          htmlBody: htmlBody.slice(0, 60000),
          snippet: result.data.snippet || '',
        },
      });
    } catch (error: any) {
      console.error('Gmail read error:', error);

      res.status(500).json({
        success: false,
        error: error.message || 'Could not read email.',
      });
    }
  }
);

app.post(
  '/api/gmail/send',