// See physfs.h. A list of directories, each showing at some place in one
// tree; the first that has a file wins.
#include "physfs.h"
#include <dirent.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>

struct PHYSFS_File { FILE *f; PHYSFS_sint64 size; int writing; };
static struct { char dir[256], at[64]; } mounts[32];
static int mountCount;
static char writeDir[256], path[1024];

static const char *skip(const char *s) { while (*s == '/') s++; return s; }

// The real path of `name` under mount i, or NULL if it is not under it
static const char *under(int i, const char *name) {
  const char *at = skip(mounts[i].at);
  size_t n = strlen(at);
  name = skip(name);
  if (n) {
    if (strncmp(name, at, n) || (name[n] && name[n] != '/')) return NULL;
    name = skip(name + n);
  }
  snprintf(path, sizeof path, "%s/%s", mounts[i].dir, name);
  return path;
}
static int find(const char *name) {
  struct stat st;
  for (int i = 0; i < mountCount; i++) {
    const char *p = under(i, name);
    if (p && !stat(p, &st)) return i;
  }
  return -1;
}

int PHYSFS_init(const char *argv0) { mountCount = 0; *writeDir = 0; return 1; }
int PHYSFS_deinit(void) { mountCount = 0; return 1; }
int PHYSFS_mount(const char *dir, const char *at, int append) {
  struct stat st;
  if (mountCount == 32 || stat(dir, &st) || !S_ISDIR(st.st_mode)) return 0;
  int i = mountCount++;
  if (!append) { memmove(mounts + 1, mounts, i * sizeof *mounts); i = 0; }
  snprintf(mounts[i].dir, sizeof mounts[i].dir, "%s", dir);
  snprintf(mounts[i].at, sizeof mounts[i].at, "%s", at ? at : "");
  return 1;
}
int PHYSFS_setWriteDir(const char *dir) { snprintf(writeDir, sizeof writeDir, "%s", dir); return 1; }
int PHYSFS_exists(const char *name) { return find(name) >= 0; }
int PHYSFS_mkdir(const char *name) {
  if (!*writeDir) return 0;
  snprintf(path, sizeof path, "%s/%s", writeDir, skip(name));
  for (char *p = path + 1; *p; p++) if (*p == '/') { *p = 0; mkdir(path, 0777); *p = '/'; }
  mkdir(path, 0777);
  return 1;
}
const char *PHYSFS_getRealDir(const char *name) { int i = find(name); return i < 0 ? NULL : mounts[i].dir; }
char **PHYSFS_enumerateFiles(const char *dir) {
  char **list = malloc(sizeof *list);
  int n = 0;
  for (int i = 0; i < mountCount; i++) {
    const char *p = under(i, dir);
    DIR *d = p ? opendir(p) : NULL;
    if (!d) continue;
    for (struct dirent *e; (e = readdir(d));) {
      int seen = e->d_name[0] == '.' && (!e->d_name[1] || !strcmp(e->d_name, ".."));
      for (int j = 0; j < n && !seen; j++) seen = !strcmp(list[j], e->d_name);
      if (seen) continue;
      list = realloc(list, (n + 2) * sizeof *list);
      list[n++] = strdup(e->d_name);
    }
    closedir(d);
  }
  list[n] = NULL;
  return list;
}
void PHYSFS_freeList(void *l) { for (char **p = l; *p; p++) free(*p); free(l); }

static PHYSFS_File *open_(const char *p, const char *mode) {
  struct stat st;
  if (*mode == 'r' && (stat(p, &st) || S_ISDIR(st.st_mode))) return NULL;
  FILE *f = fopen(p, mode);
  if (!f) return NULL;
  PHYSFS_File *h = malloc(sizeof *h);
  h->f = f; h->writing = *mode != 'r'; h->size = h->writing ? 0 : st.st_size;
  return h;
}
PHYSFS_File *PHYSFS_openRead(const char *name) { int i = find(name); return i < 0 ? NULL : open_(under(i, name), "rb"); }
static PHYSFS_File *write_(const char *name, const char *mode) {
  if (!*writeDir) return NULL;
  snprintf(path, sizeof path, "%s/%s", writeDir, skip(name));
  return open_(path, mode);
}
PHYSFS_File *PHYSFS_openWrite(const char *name) { return write_(name, "wb"); }
PHYSFS_File *PHYSFS_openAppend(const char *name) { return write_(name, "ab"); }
int PHYSFS_close(PHYSFS_File *h) { int ok = !fclose(h->f); free(h); return ok; }
int PHYSFS_flush(PHYSFS_File *h) { return !fflush(h->f); }
int PHYSFS_eof(PHYSFS_File *h) { return !h->writing && ftell(h->f) >= h->size; }
int PHYSFS_seek(PHYSFS_File *h, PHYSFS_uint64 pos) { return !fseek(h->f, pos, SEEK_SET); }
PHYSFS_sint64 PHYSFS_tell(PHYSFS_File *h) { return ftell(h->f); }
PHYSFS_sint64 PHYSFS_fileLength(PHYSFS_File *h) { return h->size; }
int PHYSFS_setBuffer(PHYSFS_File *h, PHYSFS_uint64 size) { return 1; }
PHYSFS_sint64 PHYSFS_readBytes(PHYSFS_File *h, void *p, PHYSFS_uint64 n) { return fread(p, 1, n, h->f); }
PHYSFS_sint64 PHYSFS_writeBytes(PHYSFS_File *h, const void *p, PHYSFS_uint64 n) { return fwrite(p, 1, n, h->f); }
PHYSFS_sint64 PHYSFS_read(PHYSFS_File *h, void *p, PHYSFS_uint32 size, PHYSFS_uint32 n) { return fread(p, size, n, h->f); }
int PHYSFS_getLastErrorCode(void) { return 0; }
const char *PHYSFS_getErrorByCode(int code) { return "file error"; }
const char *PHYSFS_getLastError(void) { return "file error"; }
int PHYSFS_mountHandle(PHYSFS_File *f, const char *name, const char *at, int append) { PHYSFS_close(f); return 0; }
