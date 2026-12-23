import { Component, DestroyRef, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, inject } from '@angular/core';
import { ChevronDown, Filter, LucideAngularModule, RotateCcw, Search, X } from 'lucide-angular';
import { FilterMemoryService } from '../../../../core/services/filter-memory.service';

const EXPANDED_STORAGE_KEY = 'filtersPanelExpanded';
const SEARCH_DEBOUNCE_MS = 300;

/**
 * The single filter block of every list/report page (customer remark 23.12.2026: filters used to
 * look and open differently on each page). A page only projects its `app-select`s into it.
 *
 * - The search box is always visible; the rest is folded by «Filtrlər».
 * - The open/closed state is one preference for all pages (localStorage), by default open on
 *   desktop and closed on phones. The panel still opens itself when the page starts with active
 *   filters, so a selection is never applied invisibly.
 * - `activeCount` = filters that differ from the page's default state; «Təmizlə» returns to it.
 */
@Component({
    selector: 'app-filter-panel',
    imports: [LucideAngularModule],
    templateUrl: './filter-panel.component.html'
})
export class FilterPanelComponent implements OnInit, OnChanges {
    @Input() activeCount = 0;
    /** false for pages that have a search box only. */
    @Input() hasFilters = true;
    /** The search box is shown only when a placeholder is given. */
    @Input() searchPlaceholder = '';
    @Input() search = '';

    /** Debounced and trimmed; clearing emits immediately. */
    @Output() searchChange = new EventEmitter<string>();
    /** The page must reset its filters AND its search. */
    @Output() cleared = new EventEmitter<void>();

    readonly SearchIcon = Search;
    readonly FilterIcon = Filter;
    readonly ChevronDown = ChevronDown;
    readonly RotateCcw = RotateCcw;
    readonly X = X;

    expanded = true;
    term = '';

    private lastEmitted = '';
    private debounceTimer: ReturnType<typeof setTimeout> | null = null;
    private filterMemory = inject(FilterMemoryService);

    constructor() {
        inject(DestroyRef).onDestroy(() => this.cancelPendingSearch());
    }

    ngOnInit(): void {
        const restored = this.filterMemory.takeRestored();
        this.expanded = restored || this.activeCount > 0 || this.readPreference();
    }

    ngOnChanges(changes: SimpleChanges): void {
        // Skip the echo of our own emit: the user may already have typed further.
        if (changes['search'] && (this.search ?? '') !== this.lastEmitted) {
            this.setTerm(this.search ?? '');
        }
    }

    get canClear(): boolean {
        return this.activeCount > 0 || !!this.term;
    }

    toggle(): void {
        this.expanded = !this.expanded;
        try {
            localStorage.setItem(EXPANDED_STORAGE_KEY, String(this.expanded));
        } catch {
            // storage unavailable — the choice simply lasts until the page is left
        }
    }

    onType(event: Event): void {
        this.term = (event.target as HTMLInputElement).value;
        this.cancelPendingSearch();
        this.debounceTimer = setTimeout(() => this.emitSearch(), SEARCH_DEBOUNCE_MS);
    }

    emitSearch(): void {
        this.cancelPendingSearch();
        const value = this.term.trim();
        if (value === this.lastEmitted) return;
        this.lastEmitted = value;
        this.searchChange.emit(value);
    }

    clearSearch(): void {
        this.term = '';
        this.emitSearch();
    }

    clearAll(): void {
        this.setTerm('');
        this.cleared.emit();
    }

    private setTerm(value: string): void {
        this.cancelPendingSearch();
        this.term = value;
        this.lastEmitted = value;
    }

    private cancelPendingSearch(): void {
        if (this.debounceTimer) clearTimeout(this.debounceTimer);
        this.debounceTimer = null;
    }

    private readPreference(): boolean {
        try {
            const saved = localStorage.getItem(EXPANDED_STORAGE_KEY);
            if (saved !== null) return saved === 'true';
            return window.matchMedia('(min-width: 768px)').matches;
        } catch {
            return true;
        }
    }
}
