// The test DOM has a working network, and the default API address is a site
// that may be running on this machine. Nothing leaves a test: what a test needs
// it stubs over these.
class NoNetwork {
  constructor() {
    throw new Error("Tests have no network: stub this first.");
  }
}

Object.assign(globalThis, {
  fetch: async () =>
    await Promise.reject(
      new TypeError("Tests have no network: stub `fetch` first."),
    ),
  WebSocket: NoNetwork,
  XMLHttpRequest: NoNetwork,
});

// Popups wait for animations that never finish here. Without the API they close
// at once.
Reflect.deleteProperty(Element.prototype, "getAnimations");
Reflect.deleteProperty(Element.prototype, "animate");
