import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const auth = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items) => {
          for (const item of items) request.cookies.set(item.name, item.value);
          response = NextResponse.next({ request });
          for (const item of items) response.cookies.set(item.name, item.value, item.options);
        },
      },
    },
  );
  await auth.auth.getUser();
  return response;
}

export const config = { matcher: ["/", "/account", "/finance/monthly", "/api/desk/:path*", "/api/admin/:path*"] };
