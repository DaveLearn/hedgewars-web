// The part of PhysicsFS that Hedgewars uses, on plain files (port/physfs.c).
// Directories only: a browser has no use for zipped add-ons.
#pragma once
#include <stdint.h>
#include <stddef.h>
typedef uint8_t PHYSFS_uint8; typedef int32_t PHYSFS_sint32; typedef uint32_t PHYSFS_uint32;
typedef int64_t PHYSFS_sint64; typedef uint64_t PHYSFS_uint64;
typedef int PHYSFS_ErrorCode;
typedef struct PHYSFS_File PHYSFS_File;
#define PHYSFS_VER_MAJOR 3
#define PHYSFS_VER_MINOR 2
#define PHYSFS_DECL
int PHYSFS_init(const char *argv0);
int PHYSFS_deinit(void);
int PHYSFS_mount(const char *dir, const char *at, int append);
int PHYSFS_mountHandle(PHYSFS_File *f, const char *name, const char *at, int append);   // never works here
int PHYSFS_setWriteDir(const char *dir);
int PHYSFS_exists(const char *name);
int PHYSFS_mkdir(const char *name);
const char *PHYSFS_getRealDir(const char *name);
char **PHYSFS_enumerateFiles(const char *dir);
void PHYSFS_freeList(void *list);
PHYSFS_File *PHYSFS_openRead(const char *name);
PHYSFS_File *PHYSFS_openWrite(const char *name);
PHYSFS_File *PHYSFS_openAppend(const char *name);
int PHYSFS_close(PHYSFS_File *f);
int PHYSFS_flush(PHYSFS_File *f);
int PHYSFS_eof(PHYSFS_File *f);
int PHYSFS_seek(PHYSFS_File *f, PHYSFS_uint64 pos);
PHYSFS_sint64 PHYSFS_tell(PHYSFS_File *f);
PHYSFS_sint64 PHYSFS_fileLength(PHYSFS_File *f);
int PHYSFS_setBuffer(PHYSFS_File *f, PHYSFS_uint64 size);
PHYSFS_sint64 PHYSFS_readBytes(PHYSFS_File *f, void *p, PHYSFS_uint64 n);
PHYSFS_sint64 PHYSFS_writeBytes(PHYSFS_File *f, const void *p, PHYSFS_uint64 n);
PHYSFS_sint64 PHYSFS_read(PHYSFS_File *f, void *p, PHYSFS_uint32 size, PHYSFS_uint32 n);
int PHYSFS_getLastErrorCode(void);
const char *PHYSFS_getErrorByCode(int code);
const char *PHYSFS_getLastError(void);
