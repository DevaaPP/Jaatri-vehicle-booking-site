import { describe, expect, it } from "vitest";
import { nextSupportRefreshDelay, SUPPORT_REFRESH_ACTIVE_MS, SUPPORT_REFRESH_IDLE_MS, SUPPORT_HINT_MIN_INTERVAL_MS, supportStatus } from "../supportRefreshPolicy";
describe("bounded help centre refresh",()=>{
  const state={visible:true,online:true,active:true,now:1000,deadline:301000,lastRefresh:1000};
  it("uses bounded faster active and slower idle sync",()=>{
    expect(nextSupportRefreshDelay(state)).toBe(SUPPORT_REFRESH_ACTIVE_MS);
    expect(nextSupportRefreshDelay({...state,active:false})).toBe(SUPPORT_REFRESH_IDLE_MS);
  });
  it("never starts hidden, offline or past window",()=>{
    expect(nextSupportRefreshDelay({...state,visible:false})).toBeNull();
    expect(nextSupportRefreshDelay({...state,online:false})).toBeNull();
    expect(nextSupportRefreshDelay({...state,now:301000})).toBeNull();
    expect(nextSupportRefreshDelay({...state,deadline:5000})).toBeNull();
  });
  it("coalesces opaque hints and refuses hints after window",()=>{
    expect(nextSupportRefreshDelay({...state,hint:true})).toBe(SUPPORT_HINT_MIN_INTERVAL_MS);
    expect(nextSupportRefreshDelay({...state,hint:true,now:3000})).toBe(0);
    expect(nextSupportRefreshDelay({...state,hint:true,now:301001})).toBeNull();
  });
  it("uses honest closed and queued states",()=>{
    expect(supportStatus("open").description).toContain("not been assigned");
    expect(supportStatus("resolved").description).toContain("closed");
  });
});
