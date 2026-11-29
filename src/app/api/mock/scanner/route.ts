import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const expectedToken = process.env.MALWARE_SCANNER_TOKEN?.trim();
  if (expectedToken) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${expectedToken}`) {
      return NextResponse.json(
        { error: "Unauthorized scanner request" },
        { status: 401 },
      );
    }
  }

  return NextResponse.json({ clean: true }, { status: 200 });
}

export async function GET() {
  return NextResponse.json(
    { status: "ok", service: "pglms-mock-malware-scanner" },
    { status: 200 },
  );
}
