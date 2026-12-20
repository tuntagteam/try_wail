//go:build darwin && cgo && !ios && !server

package main

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestScanAndMoveRevalidatesSelection(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)

	write := func(relative, body string) string {
		t.Helper()
		name := filepath.Join(home, relative)
		if err := os.MkdirAll(filepath.Dir(name), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(name, []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
		return name
	}
	stable := write("Library/Caches/go-build/01/artifact", "keep until reviewed")
	changed := write("Library/Caches/go-build/02/artifact", "old output")
	oldReport := write("Library/Logs/DiagnosticReports/old.ips", "old report")
	write("Library/Logs/DiagnosticReports/recent.ips", "recent report")
	unrelated := write("Projects/app.go", "source code")
	past := time.Now().Add(-8 * 24 * time.Hour)
	if err := os.Chtimes(oldReport, past, past); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Dir(unrelated), filepath.Join(home, "Library/Caches/go-build/linked")); err != nil {
		t.Fatal(err)
	}

	deck := new(DeckService)
	scan, err := deck.Scan(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(scan.Items) != 3 || scan.Items[0].Name != "01" || scan.Items[1].Name != "02" || scan.Items[2].Name != "old.ips" {
		t.Fatalf("unexpected candidates: %+v", scan.Items)
	}
	if _, err := deck.MoveToTrash(context.Background(), "expired", []string{scan.Items[0].ID}); err == nil {
		t.Fatal("accepted an expired scan")
	}

	if err := os.WriteFile(changed, []byte("new output with more bytes"), 0600); err != nil {
		t.Fatal(err)
	}
	fakeTrash := func(name string) error {
		if filepath.Base(name) != "01" {
			t.Fatalf("unexpected move: %s", name)
		}
		return os.Rename(name, filepath.Join(home, "trashed"))
	}
	result, err := deck.moveItems(context.Background(), []string{scan.Items[0].ID, scan.Items[1].ID}, fakeTrash)
	if err != nil {
		t.Fatal(err)
	}
	if result.Moved != 1 || result.Bytes != int64(len("keep until reviewed")) || len(result.Errors) != 1 {
		t.Fatalf("unexpected move result: %+v", result)
	}
	if _, err := os.Stat(stable); !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("selected item remains in place: %v", err)
	}
	for _, name := range []string{changed, unrelated} {
		if _, err := os.Stat(name); err != nil {
			t.Fatalf("expected %s to remain: %v", name, err)
		}
	}
}
