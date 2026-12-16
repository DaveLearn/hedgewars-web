// Included before every engine file: the calls that would wait or need a
// second thread go to port/web.c instead of SDL.
#pragma once
#define SDL_Delay web_Delay
#define SDL_CreateThread web_CreateThread
#define SDL_DetachThread web_DetachThread
#define SDL_CreateSemaphore web_CreateSemaphore
#define SDL_DestroySemaphore web_DestroySemaphore
#define SDL_SemWait web_SemWait
#define SDL_SemPost web_SemPost
// The mouse is the page's, which lends it to the game (WebMouse)
#define SDL_SetRelativeMouseMode web_SetRelativeMouseMode
#define SDL_ShowCursor web_ShowCursor
#define SDL_WarpMouseInWindow web_WarpMouseInWindow
