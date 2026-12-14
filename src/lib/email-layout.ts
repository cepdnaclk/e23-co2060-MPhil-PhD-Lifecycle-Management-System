// Also imported by the standalone IT commands. Keep this free of Next and DB dependencies.
export function escapeHtml(value: unknown) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function emailButton(label: string, href: string) {
  const url = new URL(href);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("An email button requires a secure link.");
  }
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0">
    <tr><td bgcolor="#791c2b" style="border-radius:8px;mso-padding-alt:14px 24px">
      <a href="${escapeHtml(url.href)}" style="display:inline-block;padding:14px 24px;color:#ffffff;font:bold 16px/22px Arial,sans-serif;text-decoration:none">${escapeHtml(label)}</a>
    </td></tr>
  </table>`;
}

export function emailNote(content: string) {
  return `<p style="margin:22px 0 0;padding:14px 16px;background-color:#fff8e6;border-left:4px solid #e9af14;color:#59421c;font-size:14px;line-height:22px">${content}</p>`;
}

// Wrap the already escaped body once at delivery, including old outbox messages.
export function renderEmailHtml(subject: string, bodyHtml: string, origin: string) {
  const title = escapeHtml(subject);
  const site = escapeHtml(origin);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>
    @media only screen and (max-width:480px) {
      .outer { padding:12px 6px !important }
      .inset { padding-left:20px !important; padding-right:20px !important }
      .heading { font-size:23px !important; line-height:30px !important }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f4f2ef;color:#302c36;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f2ef">
    <tr><td class="outer" align="center" style="padding:32px 12px">
      <!--[if mso]><table role="presentation" width="600"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff"
        style="max-width:600px;table-layout:fixed;border:1px solid #e7e1db;border-radius:14px;overflow:hidden">
        <tr><td class="inset" style="padding:24px 36px">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            <tr>
              <td width="68"><img src="${site}/uni-logo.png" width="54" height="54" alt="" style="display:block;border:0"></td>
              <td style="color:#711b28;font:bold 20px/25px Georgia,serif">University of Peradeniya<br>
                <span style="color:#595361;font:14px/22px Arial,sans-serif">Faculty of Engineering</span>
              </td>
            </tr>
          </table>
        </td></tr>
        <tr><td class="inset" bgcolor="#681927" style="padding:24px 36px 26px;border-bottom:5px solid #f2b705">
          <div style="color:#ffda72;font:bold 12px/18px Arial,sans-serif;letter-spacing:2px">PGSMS</div>
          <h1 class="heading" style="margin:6px 0 0;color:#ffffff;font:bold 27px/35px Arial,sans-serif;overflow-wrap:anywhere;word-break:break-word">${title}</h1>
        </td></tr>
        <tr><td class="inset" style="padding:14px 36px 30px;color:#302c36;font:16px/26px Arial,sans-serif;overflow-wrap:anywhere;word-break:break-word">
          ${bodyHtml}
        </td></tr>
        <tr><td class="inset" bgcolor="#faf8f6" style="border-top:1px solid #eee5de;padding:18px 36px;font:14px/22px Arial,sans-serif">
          <a href="${site}/login" style="color:#791c2b;font-weight:bold">Sign in to PGSMS</a>
          <span aria-hidden="true" style="color:#b99952">&nbsp; &nbsp;|&nbsp; &nbsp;</span>
          <a href="${site}/help" style="color:#791c2b;font-weight:bold">Help Center</a>
        </td></tr>
      </table>
      <p style="margin:20px 10px 0;color:#615963;font:13px/21px Arial,sans-serif;text-align:center">
        Postgraduate Student Management System<br>University of Peradeniya &middot; Sri Lanka
      </p>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;
}
