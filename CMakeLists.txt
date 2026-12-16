# Builds Hedgewars' engine for the browser. The engine is written in Pascal;
# its own converter (pas2c, in Haskell) turns that into C first.
cmake_minimum_required(VERSION 3.24)
project(hedgewars-web C)
set(CMAKE_C_STANDARD 17)
set(CMAKE_C_EXTENSIONS ON)
add_compile_options("-ffile-prefix-map=${CMAKE_SOURCE_DIR}/=")
set(E ${CMAKE_SOURCE_DIR}/engine)
set(C ${CMAKE_BINARY_DIR}/c)
set(P2C ${CMAKE_BINARY_DIR}/pas2c)

file(GLOB HS CONFIGURE_DEPENDS ${E}/tools/pas2c/*.hs)
add_custom_command(OUTPUT ${P2C}/pas2c DEPENDS ${HS}
  COMMAND ${CMAKE_COMMAND} -E make_directory ${P2C}
  COMMAND ghc -v0 -w -O1 --make ${E}/tools/pas2c/Main.hs -i${E}/tools/pas2c -o ${P2C}/pas2c -odir ${P2C} -hidir ${P2C})

file(GLOB PAS CONFIGURE_DEPENDS ${E}/hedgewars/*.pas)
set(GEN)
foreach(f ${PAS})
  get_filename_component(n ${f} NAME_WE)
  if(NOT n MATCHES "^(uTouch|PNGh|pas2cSystem|pas2cRedo|hwLibrary|uVideoRec)$")
    list(APPEND GEN ${C}/${n}.c)
  endif()
endforeach()
# -a: where config.inc is looked for too
add_custom_command(OUTPUT ${GEN} DEPENDS ${P2C}/pas2c ${PAS} ${E}/hedgewars/options.inc port/config.inc
  COMMAND ${CMAKE_COMMAND} -E make_directory ${C}
  COMMAND ${CMAKE_COMMAND} -E copy ${CMAKE_SOURCE_DIR}/port/config.inc ${C}/config.inc
  COMMAND ${P2C}/pas2c -n hwengine -i ${E}/hedgewars -o ${C} -a ${C}
          -d ENDIAN_LITTLE -d DEBUGFILE -d WEBGL -d GL2 > ${C}/pas2c.log)

file(GLOB RTL CONFIGURE_DEPENDS ${E}/project_files/hwc/rtl/*.c)
file(GLOB LUA CONFIGURE_DEPENDS ${E}/misc/liblua/*.c)
list(FILTER LUA EXCLUDE REGEX "/print\\.c$")
set(PORTS --use-port=sdl2 --use-port=sdl2_image:formats=png --use-port=sdl2_mixer:formats=ogg --use-port=sdl2_ttf)

add_library(support OBJECT ${LUA} port/physfs.c port/web.c
  ${E}/misc/libphyslayer/hwpacksmounter.c ${E}/misc/libphyslayer/physfslualoader.c ${E}/misc/libphyslayer/physfsrwops.c)
target_include_directories(support PRIVATE port ${E}/misc/liblua ${E}/misc/libphyslayer)
target_compile_options(support PRIVATE ${PORTS} -O3 -w -sSUPPORT_LONGJMP=wasm)

add_executable(hwengine ${GEN} ${RTL})
target_link_libraries(hwengine PRIVATE support)
target_include_directories(hwengine PRIVATE ${E}/project_files/hwc/rtl ${C} port ${E}/misc/liblua ${E}/misc/libphyslayer)
target_compile_definitions(hwengine PRIVATE PAS2C GL2 GL_GLEXT_PROTOTYPES)
target_compile_options(hwengine PRIVATE ${PORTS} -O3 -w -fno-strict-aliasing -fwrapv -sSUPPORT_LONGJMP=wasm
  -Werror=incompatible-pointer-types -Werror=implicit-function-declaration -include ${CMAKE_SOURCE_DIR}/port/hooks.h)
target_link_options(hwengine PRIVATE ${PORTS} -O3 -sSUPPORT_LONGJMP=wasm -sSTACK_SIZE=8MB
  -sMODULARIZE -sEXPORT_NAME=createHedgewars -sENVIRONMENT=web,worker,node -sALLOW_MEMORY_GROWTH -sINITIAL_MEMORY=128MB
  -sFORCE_FILESYSTEM -sINVOKE_RUN=0 -sEXIT_RUNTIME=0 -sMIN_WEBGL_VERSION=1 -sMAX_WEBGL_VERSION=2
  --profiling-funcs -sASYNCIFY "-sASYNCIFY_ONLY=@${CMAKE_SOURCE_DIR}/port/thinking.txt"
  -sEXPORTED_FUNCTIONS=_main,_WebStep,_WebResize,_WebMouse
  -sEXPORTED_RUNTIME_METHODS=FS,callMain,HEAPU8)
set_target_properties(hwengine PROPERTIES LINK_DEPENDS ${CMAKE_SOURCE_DIR}/port/thinking.txt)
