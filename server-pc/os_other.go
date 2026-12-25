//go:build !windows

package main

func keepAwake()                   {}
func openBrowser(string)           {}
func autostart(string, bool) error { return nil }
