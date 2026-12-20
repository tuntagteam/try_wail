package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Drive struct {
	Total     uint64 `json:"total"`
	Available uint64 `json:"available"`
}

type Candidate struct {
	ID       string `json:"id"`
	Category string `json:"category"`
	Name     string `json:"name"`
	Path     string `json:"path"`
	Bytes    int64  `json:"bytes"`
}

type ScanResult struct {
	ID       string      `json:"id"`
	Items    []Candidate `json:"items"`
	Warnings []string    `json:"warnings"`
}

type MoveResult struct {
	Moved  int      `json:"moved"`
	Bytes  int64    `json:"bytes"`
	Errors []string `json:"errors"`
}

type scanTarget struct {
	category string
	folder   string
	reports  bool
}

var scanTargets = []scanTarget{
	{"xcode", "Library/Developer/Xcode/DerivedData", false},
	{"javascript", ".npm/_cacache", false},
	{"javascript", "Library/Caches/Yarn", false},
	{"go", "Library/Caches/go-build", false},
	{"reports", "Library/Logs/DiagnosticReports", true},
}

type scannedItem struct {
	Candidate
	relative  string
	info      fs.FileInfo
	signature [sha256.Size]byte
}

type DeckService struct {
	mu     sync.Mutex
	scanID uint64
	home   string
	items  map[string]scannedItem
}

func (*DeckService) Storage() (Drive, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return Drive{}, err
	}
	return platformStorage(home)
}

func (d *DeckService) Scan(ctx context.Context) (ScanResult, error) {
	if !nativeCleanup {
		return ScanResult{}, errUnavailable
	}

	d.mu.Lock()
	defer d.mu.Unlock()

	home, err := os.UserHomeDir()
	if err != nil {
		return ScanResult{}, err
	}
	home, err = filepath.EvalSymlinks(home)
	if err != nil {
		return ScanResult{}, err
	}
	root, err := os.OpenRoot(home)
	if err != nil {
		return ScanResult{}, err
	}
	defer root.Close()

	scanID := d.scanID + 1
	result := ScanResult{
		ID: strconv.FormatUint(scanID, 10), Items: []Candidate{}, Warnings: []string{},
	}
	items := make(map[string]scannedItem)

	for _, target := range scanTargets {
		if _, err := plainPath(root, target.folder); err != nil {
			if !errors.Is(err, fs.ErrNotExist) {
				result.Warnings = append(result.Warnings, "Could not read ~/"+target.folder)
			}
			continue
		}
		entries, err := fs.ReadDir(root.FS(), target.folder)
		if err != nil {
			result.Warnings = append(result.Warnings, "Could not read ~/"+target.folder)
			continue
		}

		skipped := 0
		for _, entry := range entries {
			if err := ctx.Err(); err != nil {
				return ScanResult{}, err
			}
			if !scanEntry(target, entry) {
				continue
			}
			relative := filepath.Join(target.folder, entry.Name())
			info, err := plainPath(root, relative)
			if err != nil {
				skipped++
				continue
			}
			quantity, signature, err := measure(ctx, root.FS(), relative)
			if err != nil {
				if ctx.Err() != nil {
					return ScanResult{}, ctx.Err()
				}
				skipped++
				continue
			}
			if quantity == 0 {
				continue
			}
			candidate := Candidate{
				ID: strconv.Itoa(len(result.Items) + 1), Category: target.category,
				Name: entry.Name(), Path: "~/" + relative, Bytes: quantity,
			}
			result.Items = append(result.Items, candidate)
			items[candidate.ID] = scannedItem{Candidate: candidate, relative: relative, info: info, signature: signature}
		}
		if skipped > 0 {
			result.Warnings = append(result.Warnings, fmt.Sprintf("Skipped %d unreadable or changed items in ~/%s", skipped, target.folder))
		}
	}
	d.scanID, d.home, d.items = scanID, home, items
	return result, nil
}

func (d *DeckService) MoveToTrash(ctx context.Context, scanID string, ids []string) (MoveResult, error) {
	d.mu.Lock()
	defer d.mu.Unlock()

	if !nativeCleanup {
		return MoveResult{}, errUnavailable
	}
	if d.items == nil || scanID != strconv.FormatUint(d.scanID, 10) {
		return MoveResult{}, errors.New("Scan again before moving items to Trash")
	}
	return d.moveItems(ctx, ids, platformTrash)
}

func (d *DeckService) moveItems(ctx context.Context, ids []string, trash func(string) error) (MoveResult, error) {
	seen := make(map[string]bool)
	for _, id := range ids {
		if _, ok := d.items[id]; !ok || seen[id] {
			return MoveResult{}, errors.New("The selection is no longer valid. Scan again")
		}
		seen[id] = true
	}

	root, err := os.OpenRoot(d.home)
	if err != nil {
		return MoveResult{}, err
	}
	defer root.Close()

	result := MoveResult{Errors: []string{}}
	for _, id := range ids {
		item := d.items[id]
		if ctx.Err() != nil {
			result.Errors = append(result.Errors, "Cleanup canceled before all selected items could be moved")
			break
		}
		info, err := plainPath(root, item.relative)
		if err != nil || !os.SameFile(item.info, info) {
			result.Errors = append(result.Errors, item.Path+" changed since the scan")
			continue
		}
		_, signature, err := measure(ctx, root.FS(), item.relative)
		if err != nil || signature != item.signature {
			result.Errors = append(result.Errors, item.Path+" changed or could not be verified")
			continue
		}
		// Verify the absolute path again before handing it off to Finder's Trash.
		absolute := filepath.Join(d.home, item.relative)
		resolved, err := filepath.EvalSymlinks(absolute)
		if err != nil || resolved != absolute {
			result.Errors = append(result.Errors, item.Path+" changed since the scan")
			continue
		}
		info, err = os.Lstat(absolute)
		if err != nil || !os.SameFile(item.info, info) || !item.info.ModTime().Equal(info.ModTime()) {
			result.Errors = append(result.Errors, item.Path+" changed since the scan")
			continue
		}
		if err := trash(absolute); err != nil {
			result.Errors = append(result.Errors, item.Path+" could not be moved: "+err.Error())
			continue
		}
		delete(d.items, id)
		result.Moved++
		result.Bytes += item.Bytes
	}
	return result, nil
}

func scanEntry(target scanTarget, entry fs.DirEntry) bool {
	if entry.Type()&fs.ModeSymlink != 0 || strings.HasPrefix(entry.Name(), ".") {
		return false
	}
	if !target.reports {
		return entry.IsDir() || entry.Type().IsRegular()
	}
	switch strings.ToLower(filepath.Ext(entry.Name())) {
	case ".ips", ".crash", ".hang", ".spin", ".diag":
		if info, err := entry.Info(); err == nil {
			return info.Mode().IsRegular() && time.Since(info.ModTime()) >= 7*24*time.Hour
		}
	}
	return false
}

func plainPath(root *os.Root, relative string) (fs.FileInfo, error) {
	var info fs.FileInfo
	var err error
	path := ""
	for _, part := range strings.Split(relative, string(filepath.Separator)) {
		path = filepath.Join(path, part)
		info, err = root.Lstat(path)
		if err != nil {
			return nil, err
		}
		if info.Mode()&fs.ModeSymlink != 0 {
			return nil, errors.New("symbolic link")
		}
	}
	return info, nil
}

func measure(ctx context.Context, filesystem fs.FS, relative string) (int64, [sha256.Size]byte, error) {
	digest := sha256.New()
	var bytes int64
	err := fs.WalkDir(filesystem, relative, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		if info.Mode().IsRegular() {
			bytes += info.Size()
		}
		fmt.Fprintf(digest, "%q %d %d %d\n", path, info.Mode(), info.Size(), info.ModTime().UnixNano())
		return nil
	})
	var signature [sha256.Size]byte
	copy(signature[:], digest.Sum(nil))
	return bytes, signature, err
}

var errUnavailable = errors.New("Cleanup is available in the macOS desktop app")
