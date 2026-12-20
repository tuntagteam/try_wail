//go:build darwin && cgo && !ios && !server

package main

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Foundation
#include <Foundation/Foundation.h>
#include <stdlib.h>
#include <string.h>

static char *moveToTrash(const char *path) {
	@autoreleasepool {
		NSString *name = [NSString stringWithUTF8String:path];
		if (name == nil) {
			return strdup("macOS could not read the filename");
		}
		NSError *error = nil;
		NSURL *url = [NSURL fileURLWithPath:name];
		if ([[NSFileManager defaultManager] trashItemAtURL:url resultingItemURL:nil error:&error]) {
			return NULL;
		}
		const char *message = [[error localizedDescription] UTF8String];
		return strdup(message == NULL ? "macOS could not move this item" : message);
	}
}
*/
import "C"

import (
	"errors"
	"syscall"
	"unsafe"
)

const nativeCleanup = true

func platformStorage(path string) (Drive, error) {
	var stat syscall.Statfs_t
	if err := syscall.Statfs(path, &stat); err != nil {
		return Drive{}, err
	}
	return Drive{
		Total: stat.Blocks * uint64(stat.Bsize), Available: stat.Bavail * uint64(stat.Bsize),
	}, nil
}

func platformTrash(path string) error {
	name := C.CString(path)
	defer C.free(unsafe.Pointer(name))
	message := C.moveToTrash(name)
	if message == nil {
		return nil
	}
	defer C.free(unsafe.Pointer(message))
	return errors.New(C.GoString(message))
}
