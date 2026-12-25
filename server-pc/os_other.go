//go:build !windows

package main

import "golang.org/x/sys/unix"

func keepAwake()                   {}
func openBrowser(string)           {}
func autostart(string, bool) error { return nil }

func diskFree(p string) (uint64, error) {
	var st unix.Statfs_t
	if err := unix.Statfs(p, &st); err != nil {
		return 0, err
	}
	return st.Bavail * uint64(st.Bsize), nil
}
