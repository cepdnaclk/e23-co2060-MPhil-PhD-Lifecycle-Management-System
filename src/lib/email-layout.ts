import { readFileSync } from "node:fs";
import { join } from "node:path";

class TrustedEmailHtml {
  readonly value: string;

  constructor(value: string) {
    this.value = value;
  }
}

export function escapeHtml(value: unknown) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function emailHtml(
  strings: TemplateStringsArray,
  ...values: unknown[]
) {
  return strings.reduce((result, part, index) => {
    const value = values[index];
    const renderedValue =
      value instanceof TrustedEmailHtml
        ? value.value
        : value === undefined
          ? ""
          : escapeHtml(value);

    return result + part + renderedValue;
  }, "");
}

export function optionalLabeledParagraph(label: string, value?: string) {
  return new TrustedEmailHtml(
    value ? emailHtml`<p><strong>${label}:</strong><br />${value}</p>` : "",
  );
}

export function validateEmailLink(value: string) {
  const url = new URL(value);

  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    url.username ||
    url.password
  ) {
    throw new Error("Email links must use an HTTP(S) URL without credentials.");
  }

  return url.toString();
}

export function emailHeading(title: string) {
  return new TrustedEmailHtml(emailHtml`
    <h1 style="margin:0 0 20px;color:#721c24;font-family:Montserrat,Arial,sans-serif;font-size:28px;line-height:1.22;font-weight:700;letter-spacing:-0.6px">${title}</h1>
  `);
}

export function emailButton(label: string, url: string) {
  return new TrustedEmailHtml(emailHtml`
    <table role="presentation" border="0" cellspacing="0" cellpadding="0" style="margin:24px 0">
      <tr>
        <td bgcolor="#721c24" style="background-color:#721c24;border-radius:8px;text-align:center;mso-padding-alt:14px 24px">
          <a href="${validateEmailLink(url)}" style="display:block;padding:14px 24px;color:#ffffff;font-size:16px;line-height:22px;font-weight:bold;text-decoration:none;border-radius:8px">${label}&nbsp;&nbsp;<span aria-hidden="true" style="color:#ffcf54">&rarr;</span></a>
        </td>
      </tr>
    </table>
  `);
}

const sealCid = "university-seal@pgsms";
let seal: Buffer | null | undefined;

function getSeal() {
  if (seal === undefined) {
    try {
      seal = readFileSync(join(process.cwd(), "public", "uni-logo.png"));
    } catch {
      // A missing optional image must never block a password or academic email.
      seal = null;
    }
  }
  return seal;
}

// Apply the frame only at delivery so queued messages share the design without
// storing the seal or layout in the outbox. The body is already rendered HTML.
export function renderEmailForDelivery(bodyHtml: string) {
  const image = getSeal();
  const attachments = image ? [{
    filename: "university-seal.png", content: image, cid: sealCid,
    contentType: "image/png", contentDisposition: "inline",
  }] : [];
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Postgraduate Student Management System</title>
  <style>
    @media only screen and (max-width:480px) {
      .email-page { padding:12px 8px !important; }
      .email-header { padding:20px 16px !important; background-image:none !important; }
      .email-content { padding:24px 18px !important; }
      .email-header img { width:46px !important; height:46px !important; }
      .email-name { font-size:17px !important; }
      .email-content h1 { font-size:24px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f7f3ed">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#f7f3ed" style="width:100%;table-layout:fixed;background-color:#f7f3ed">
    <tr><td class="email-page" align="center" style="padding:32px 12px">
      <!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->
      <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="width:100%;max-width:600px;table-layout:fixed;background-color:#ffffff;border-radius:16px;font-family:Inter,Arial,sans-serif;text-align:left;color:#30292b">
        <tr>
          <td class="email-header" bgcolor="#721c24" style="padding:26px 34px;border-radius:16px 16px 0 0;border-bottom:5px solid #ffb606;background-color:#721c24;background-image:radial-gradient(ellipse 28% 140% at 105% -30%,#9b3438 0%,#922c32 67%,#e9a633 68%,#e9a633 69%,#84242e 70%,#84242e 85%,#b44943 86%,#b44943 87%,transparent 88%),linear-gradient(110deg,#5b111e,#871f2c)">
            <table role="presentation" border="0" cellspacing="0" cellpadding="0">
              <tr>
                ${image ? `<td style="padding-right:14px"><img src="cid:${sealCid}" alt="" width="62" height="62" style="display:block;border:0;border-radius:50%"></td>` : ""}
                <td style="color:#ffffff">
                  <div class="email-name" style="font-family:Montserrat,Arial,sans-serif;font-size:21px;font-weight:bold;line-height:1.25">University of Peradeniya</div>
                  <div style="margin-top:4px;font-size:14px;line-height:1.4;color:#ffda80">Faculty of Engineering</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td class="email-content" style="padding:32px 36px;font-size:16px;line-height:1.55;overflow-wrap:anywhere;word-wrap:break-word">
            ${bodyHtml}
          </td>
        </tr>
        <tr>
          <td align="center" bgcolor="#fdf9f3" style="padding:18px 16px;border-top:1px solid #eee3d5;border-radius:0 0 16px 16px;font-size:13px;line-height:1.5;color:#6c5053">
            Postgraduate Student Management System
          </td>
        </tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;
  return { html, attachments };
}
