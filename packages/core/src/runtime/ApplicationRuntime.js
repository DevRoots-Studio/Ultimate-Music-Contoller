let registeredMainController = null;
let registeredApiApplication = null;

let mainControllerPromise = null;
let resolveMainControllerPromise = null;
let rejectMainControllerPromise = null;

function resetMainControllerPromise() {
  mainControllerPromise = new Promise((resolve, reject) => {
    resolveMainControllerPromise = resolve;
    rejectMainControllerPromise = reject;
  });
}

resetMainControllerPromise();

export function registerMainController(mainController) {
  registeredMainController = mainController;
  resolveMainControllerPromise?.(mainController);
  return mainController;
}

export function getRegisteredMainController() {
  return registeredMainController;
}

export async function waitForRegisteredMainController(timeoutMs = 0) {
  if (registeredMainController) {
    return registeredMainController;
  }

  if (!timeoutMs || timeoutMs <= 0) {
    return mainControllerPromise;
  }

  let timeoutId;
  try {
    return await Promise.race([
      mainControllerPromise,
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(
            new Error(
              `Timed out after ${timeoutMs}ms waiting for the main controller runtime.`,
            ),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

export function failRegisteredMainController(error) {
  rejectMainControllerPromise?.(
    error instanceof Error ? error : new Error(String(error)),
  );
}

export function clearRegisteredMainController() {
  registeredMainController = null;
  resetMainControllerPromise();
}

export function registerApiApplication(app) {
  registeredApiApplication = app;
  return app;
}

export function getRegisteredApiApplication() {
  return registeredApiApplication;
}

export function clearRegisteredApiApplication() {
  registeredApiApplication = null;
}
