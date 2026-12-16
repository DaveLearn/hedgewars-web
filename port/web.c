// What stands in for the desktop around the engine: the socket to the menu
// program, and the thread in which the computer's hedgehogs think.
#include <emscripten.h>
#include <emscripten/fiber.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// ---- The menu program's socket -------------------------------------------
// What the page sends waits here until the engine asks. What the engine sends
// goes to Module.fromEngine at once, so its answer is there before the engine
// looks for it: nothing ever has to wait.
static uint8_t *in;
static int inStart, inEnd, inSize;

EMSCRIPTEN_KEEPALIVE uint8_t *web_in(int len) {   // room for len bytes
  if (inStart == inEnd) inStart = inEnd = 0;
  if (inEnd + len > inSize) in = realloc(in, inSize = (inEnd + len) * 2);
  uint8_t *p = in + inEnd;
  inEnd += len;
  return p;
}
EM_JS(void, web_out, (const void *p, int len), { Module.fromEngine(HEAPU8.slice(p, p + len)); });

int SDLNet_Init(void) { return 0; }
void SDLNet_Quit(void) {}
void *SDLNet_AllocSocketSet(int n) { return calloc(1, 64); }
void SDLNet_FreeSocketSet(void *s) { free(s); }
int SDLNet_AddSocket(void *set, void *s) { return 1; }
int SDLNet_ResolveHost(void *a, const char *host, uint16_t port) { return 0; }
void *SDLNet_TCP_Open(void *a) { return calloc(1, 64); }
void *SDLNet_TCP_Accept(void *s) { return NULL; }
void SDLNet_TCP_Close(void *s) { free(s); }
int SDLNet_CheckSockets(void *set, uint32_t ms) { return inEnd > inStart; }
int SDLNet_TCP_Recv(void *s, void *p, int n) {
  if (n > inEnd - inStart) n = inEnd - inStart;
  memcpy(p, in + inStart, n);
  inStart += n;
  return n;
}
int SDLNet_TCP_Send(void *s, const void *p, int n) { web_out(p, n); return n; }

// ---- Thinking ------------------------------------------------------------
// On the desktop the computer's hedgehogs think in a thread of their own. Here
// the page gives them a few milliseconds per picture (web_think), on a stack
// of their own that is put aside in between. Dropping an unfinished thought is
// just forgetting that stack.
static emscripten_fiber_t page, thinker;
static char thinkStack[2 << 20], thinkAside[1 << 20], pageAside[64 << 10];
static int (*thought)(void *);
static void *thoughtArg;
static int thinking, inside, resting;
static double until, wakeAt;

static void rest(void) { inside = 0; emscripten_fiber_swap(&thinker, &page); }
static void think(void *arg) {
  thought(thoughtArg);
  thinking = 0;
  rest();
}
EMSCRIPTEN_KEEPALIVE int web_think(double ms) {
  if (!thinking || emscripten_get_now() < wakeAt) return thinking;
  until = emscripten_get_now() + ms;
  inside = 1;
  emscripten_fiber_swap(&page, &thinker);
  return thinking;
}
void web_Delay(uint32_t ms) {
  if (!inside) return;
  if (ms) wakeAt = emscripten_get_now() + ms;
  if (ms || emscripten_get_now() >= until) rest();
}
void *web_CreateThread(void *fn, const char *name, void *arg) {
  static int first = 1;
  if (strcmp(name, "think")) { ((int (*)(void *))fn)(arg); return NULL; }
  if (first) { emscripten_fiber_init_from_current_context(&page, pageAside, sizeof pageAside); first = 0; }
  emscripten_fiber_init(&thinker, think, NULL, thinkStack, sizeof thinkStack, thinkAside, sizeof thinkAside);
  thought = fn; thoughtArg = arg; thinking = 1; wakeAt = 0;
  return NULL;
}
void web_DetachThread(void *t) {}
void *web_CreateSemaphore(uint32_t n) { static int s; return &s; }
void web_DestroySemaphore(void *s) {}
// The engine waits here for an old thought to end: it ends now
int web_SemWait(void *s) { if (!inside) thinking = 0; return 0; }
int web_SemPost(void *s) { return 0; }

// SDL would pause the whole engine after every picture, seeing that it can
int SDL_SetHint(const char *name, const char *value);
__attribute__((constructor)) static void noPauses(void) {
  SDL_SetHint("SDL_EMSCRIPTEN_KEYBOARD_ELEMENT", "#canvas");   // the rest of the page has keys of its own
  SDL_SetHint("SDL_EMSCRIPTEN_ASYNCIFY", "0"); }

// Lets go of the page when a match is over; the next one gets a new engine
void SDL_QuitSubSystem(uint32_t flags);
void Mix_CloseAudio(void);
EMSCRIPTEN_KEEPALIVE void web_quit(void) { thinking = 0; Mix_CloseAudio(); SDL_QuitSubSystem(0x20 | 0x10 | 0x200 | 0x4000); }

// ---- The mouse: see hooks.h ----------------------------------------------
int web_SetRelativeMouseMode(int on) { return 0; }
int web_ShowCursor(int toggle) { return 1; }
void web_WarpMouseInWindow(void *w, int x, int y) {}
