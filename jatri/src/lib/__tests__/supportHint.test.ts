import { afterEach, describe, expect, it, vi } from "vitest";
import { notifySupportChanged } from "@/lib/supportHint";
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("support socket hint",()=>{
  it("uses only direct user room and opaque change signal, no ride/case/transcript fields",async()=>{
    vi.stubEnv("SOCKET_SERVER_URL","https://fixture.invalid");
    vi.stubEnv("SOCKET_INTERNAL_SECRET","synthetic-secret-only");
    const fetch=vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch",fetch);
    await notifySupportChanged("fixture-user");
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url,opts]=fetch.mock.calls[0];expect(url).toBe("https://fixture.invalid/emit");
    expect(JSON.parse(opts.body)).toEqual({userId:"fixture-user",event:"support-requests-updated",data:{changed:true}});
    expect(opts.signal).toBeInstanceOf(AbortSignal);
  });
  it("does not make a network request without explicit gateway configuration",async()=>{
    vi.stubEnv("SOCKET_SERVER_URL","");vi.stubEnv("NEXT_PUBLIC_SOCKET_SERVER","");
    const fetch=vi.fn();vi.stubGlobal("fetch",fetch);await notifySupportChanged("fixture-user");expect(fetch).not.toHaveBeenCalled();
  });
});
