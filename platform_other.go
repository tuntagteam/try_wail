//go:build !darwin || !cgo || ios || server

package main

const nativeCleanup = false

func platformStorage(string) (Drive, error) { return Drive{}, errUnavailable }
func platformTrash(string) error            { return errUnavailable }
