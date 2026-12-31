import { afterEach, describe, expect, it } from "vitest";
import { ApiRuntimeService } from "./api-runtime.service.js";
import {
  clearRegisteredMainController,
  getRegisteredMainController,
  registerMainController,
} from "@umc/core/runtime/ApplicationRuntime.js";

describe("ApiRuntimeService", () => {
  afterEach(() => {
    clearRegisteredMainController();
    delete process.env.API_SHARED_RUNTIME_WAIT_MS;
  });

  it("reuses the registered main controller runtime when available", async () => {
    const sharedController = {
      marker: "shared-main-controller",
      shutdown: async () => {
        throw new Error("Shared controller shutdown should not be called by ApiRuntimeService.");
      },
    };
    registerMainController(sharedController);

    const runtime = new ApiRuntimeService();
    const context = await runtime.initialize();

    expect(context).toBe(sharedController);
    expect(runtime.getContext()).toBe(sharedController);

    await runtime.shutdown();

    expect(getRegisteredMainController()).toBe(sharedController);
  });
});
