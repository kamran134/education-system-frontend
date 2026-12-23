import { Component, Input, Output, EventEmitter, forwardRef, OnInit, OnDestroy, ElementRef, ViewChild } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR, FormsModule } from '@angular/forms';

import { LucideAngularModule, ChevronDown, X } from 'lucide-angular';
import { OverlayModule } from '@angular/cdk/overlay';
import { ConnectedPosition } from '@angular/cdk/overlay';

export interface SelectOption {
  value: any;
  label: string;
  disabled?: boolean;
}

/** Case- and diacritics-insensitive form: plain toLowerCase() never matches «İ» with «i».
 *  Mirrors the backend's entity-search.util. */
function foldAzerbaijani(text: string): string {
  const map: Record<string, string> = { 'İ': 'i', 'I': 'i', 'ı': 'i', 'Ə': 'e', 'ə': 'e', 'Ö': 'o', 'ö': 'o', 'Ü': 'u', 'ü': 'u', 'Ğ': 'g', 'ğ': 'g', 'Ş': 's', 'ş': 's', 'Ç': 'c', 'ç': 'c' };
  return text.replace(/[İIıƏəÖöÜüĞğŞşÇç]/g, ch => map[ch]).toLowerCase();
}

@Component({
    selector: 'app-select',
    imports: [FormsModule, LucideAngularModule, OverlayModule],
    providers: [
        {
            provide: NG_VALUE_ACCESSOR,
            useExisting: forwardRef(() => SelectComponent),
            multi: true
        }
    ],
    template: `
    <div class="relative" #selectContainer>
      <!-- Label -->
      @if (label) {
        <label [for]="id" class="block text-sm font-medium text-gray-700 mb-1">
          {{ label }}
          @if (required) {
            <span class="text-red-500 ml-1">*</span>
          }
        </label>
      }
    
      <!-- Select Container -->
      <div class="relative">
        <!-- Single trigger element, always rendered — keeps the cdkOverlayOrigin identity
        stable across change-detection passes. Single/multi content swaps inside it. -->
        <div #selectTrigger="cdkOverlayOrigin"
          cdkOverlayOrigin
          class="relative min-h-[40px]"
          [class.cursor-pointer]="!disabled"
          [class.cursor-not-allowed]="disabled"
          [class.opacity-60]="disabled"
          (click)="toggleDropdown()"
          [class.ring-2]="isOpen"
          [class.ring-primary-500]="isOpen"
          [class.border-primary-500]="isOpen"
          [class.border-gray-300]="!isOpen && !error"
          [class.border-red-300]="error"
          class="block w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none transition-colors"
          >
          <!-- Single Select -->
          @if (!multiple) {
            <div class="flex items-center justify-between min-h-[24px]">
              <span class="block truncate" [class.text-gray-500]="!selectedOption">
                {{ selectedOption?.label || placeholder || 'Seçin...' }}
              </span>
              @if (clearable && !disabled && selectedOption) {
                <button
                  type="button"
                  class="ml-auto flex-shrink-0 rounded p-0.5 text-gray-400 hover:text-gray-600"
                  aria-label="Seçimi sil"
                  (click)="clearValue($event)"
                  >
                  <lucide-icon [img]="X" [size]="16" class="h-4 w-4"></lucide-icon>
                </button>
              }
              <lucide-icon
                [img]="ChevronDown"
                [size]="16"
                class="h-4 w-4 flex-shrink-0 text-gray-400 transition-transform duration-200"
                [class.rotate-180]="isOpen"
              ></lucide-icon>
            </div>
          }
    
          <!-- Multi Select -->
          @if (multiple) {
            <div class="flex items-center justify-between gap-2 min-h-[24px]">
              <!-- Selected Options -->
              @if (selectedOptions.length > 0) {
                <div class="flex flex-wrap gap-1">
                  @for (option of selectedOptions; track trackByValue($index, option)) {
                    <span
                      class="inline-flex items-center rounded-full bg-primary-100 px-2 py-0.5 text-xs font-medium text-primary-800">
                      {{ option.label }}
                      @if (!disabled) {
                        <button
                          type="button"
                          class="ml-1 inline-flex h-3 w-3 flex-shrink-0 items-center justify-center rounded-full text-primary-400 hover:bg-primary-200 hover:text-primary-500"
                          (click)="removeOption($event, option.value)"
                          >
                          <lucide-icon [img]="X" class="h-2 w-2"></lucide-icon>
                        </button>
                      }
                    </span>
                  }
                </div>
              } @else {
                <span class="text-gray-500">{{ placeholder || 'Seçin...' }}</span>
              }
              <lucide-icon
                [img]="ChevronDown"
                [size]="16"
                class="h-4 w-4 text-gray-400 transition-transform duration-200 flex-shrink-0"
                [class.rotate-180]="isOpen"
              ></lucide-icon>
            </div>
          }
        </div>
      </div>
    
      <!-- Error Message -->
      @if (error && errorMessage) {
        <p class="mt-1 text-sm text-red-600">
          {{ errorMessage }}
        </p>
      }
    
      <!-- Help Text -->
      @if (helpText && !error) {
        <p class="mt-1 text-sm text-gray-500">
          {{ helpText }}
        </p>
      }
    </div>
    
    <!-- CDK Overlay Dropdown -->
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="selectTrigger"
      [cdkConnectedOverlayOpen]="isOpen"
      [cdkConnectedOverlayHasBackdrop]="true"
      [cdkConnectedOverlayBackdropClass]="'cdk-overlay-transparent-backdrop'"
      (backdropClick)="closeDropdown()"
      [cdkConnectedOverlayPositions]="overlayPositions"
      [cdkConnectedOverlayMinWidth]="triggerWidth"
      >
      <div class="rounded-lg bg-white py-1 shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none max-h-60 overflow-auto mt-1">
        @if (searchable) {
          <div class="px-3 py-2 border-b border-gray-100">
            <input
              type="text"
              [(ngModel)]="searchTerm"
              placeholder="Axtarış..."
              class="w-full text-sm border-0 focus:ring-0 focus:outline-none placeholder-gray-400"
              (click)="$event.stopPropagation()"
              />
            </div>
          }
    
          @if (filteredOptions.length === 0) {
            <div class="px-3 py-2 text-sm text-gray-500">
              Nəticə tapılmadı
            </div>
          }
    
          @for (option of filteredOptions; track trackByValue($index, option)) {
            <div
              class="cursor-pointer px-3 py-2 text-sm hover:bg-gray-100 transition-colors"
              [class.bg-primary-50]="isSelected(option.value)"
              [class.text-primary-700]="isSelected(option.value)"
              [class.text-gray-400]="option.disabled"
              [class.cursor-not-allowed]="option.disabled"
              (click)="selectOption(option)"
              >
              <div class="flex items-center justify-between min-h-[24px]">
                <span>{{ option.label }}</span>
                @if (multiple && isSelected(option.value)) {
                  <div class="text-primary-600">
                    ✓
                  </div>
                }
              </div>
            </div>
          }
        </div>
      </ng-template>
    `,
    styles: [`
    :host {
      display: block;
    }
    
    ::ng-deep .cdk-overlay-transparent-backdrop {
      background: transparent;
    }
  `]
})
export class SelectComponent implements ControlValueAccessor, OnInit, OnDestroy {
  @Input() id: string = `select-${Math.random().toString(36).substr(2, 9)}`;
  @Input() label: string = '';
  @Input() placeholder: string = '';
  @Input() options: SelectOption[] = [];
  @Input() multiple: boolean = false;
  @Input() searchable: boolean = false;
  @Input() required: boolean = false;
  @Input() disabled: boolean = false;
  @Input() error: boolean = false;
  @Input() errorMessage: string = '';
  @Input() helpText: string = '';
  @Input() clearable: boolean = false;

  @Output() selectionChange = new EventEmitter<any>();

  @ViewChild('selectTrigger') selectTrigger!: ElementRef;
  @ViewChild('selectContainer') selectContainer!: ElementRef;

  // Icons
  readonly ChevronDown = ChevronDown;
  readonly X = X;

  // State
  isOpen = false;
  searchTerm = '';
  private value: any = null;
  
  // Dropdown positioning for CDK Overlay
  overlayPositions: ConnectedPosition[] = [
    {
      originX: 'start',
      originY: 'bottom',
      overlayX: 'start',
      overlayY: 'top',
      offsetY: 4
    },
    {
      originX: 'start',
      originY: 'top',
      overlayX: 'start',
      overlayY: 'bottom',
      offsetY: -4
    }
  ];
  
  triggerWidth = 0;
  
  // ControlValueAccessor
  private onChange = (value: any) => {};
  private onTouched = () => {};

  get selectedOption(): SelectOption | null {
    if (this.multiple) return null;
    return this.options.find(opt => this.sameValue(opt.value, this.value)) || null;
  }

  get selectedOptions(): SelectOption[] {
    if (!this.multiple || !Array.isArray(this.value)) return [];
    return this.options.filter(opt => this.hasValue(opt.value));
  }

  get filteredOptions(): SelectOption[] {
    if (!this.searchTerm) return this.options;
    
    const term = foldAzerbaijani(this.searchTerm);
    return this.options.filter(option => foldAzerbaijani(option.label).includes(term));
  }

  ngOnInit(): void {
    // Initialize value for multiple select
    if (this.multiple && !this.value) {
      this.value = [];
    }
  }

  ngOnDestroy(): void {
    // Cleanup if needed
  }

  toggleDropdown(): void {
    if (this.disabled) return;
    this.isOpen = !this.isOpen;
    if (this.isOpen) {
      this.onTouched();
      // Set trigger width for overlay
      if (this.selectTrigger && this.selectTrigger.nativeElement) {
        this.triggerWidth = this.selectTrigger.nativeElement.offsetWidth;
      }
    }
  }

  closeDropdown(): void {
    this.isOpen = false;
    this.searchTerm = '';
  }

  selectOption(option: SelectOption): void {
    if (option.disabled) return;

    if (this.multiple) {
      const currentValues = Array.isArray(this.value) ? [...this.value] : [];
      const index = currentValues.findIndex(v => this.sameValue(v, option.value));
      
      if (index > -1) {
        currentValues.splice(index, 1);
      } else {
        currentValues.push(option.value);
      }
      
      this.value = currentValues;
    } else {
      this.value = option.value;
      this.closeDropdown();
    }

    this.onChange(this.value);
    this.selectionChange.emit(this.value);
  }

  clearValue(event: Event): void {
    event.stopPropagation();
    this.value = null;
    this.onChange(null);
    this.selectionChange.emit(null);
  }

  removeOption(event: Event, optionValue: any): void {
    event.stopPropagation();
    
    if (this.multiple && Array.isArray(this.value)) {
      const newValue = this.value.filter(val => !this.sameValue(val, optionValue));
      this.value = newValue;
      this.onChange(this.value);
      this.selectionChange.emit(this.value);
    }
  }

  isSelected(optionValue: any): boolean {
    if (this.multiple) {
      return this.hasValue(optionValue);
    }
    return this.sameValue(this.value, optionValue);
  }

  /**
   * YENI_DUZELISLER_2026-09-17 п.1: значения сравниваются без учёта типа. Опции селектов —
   * id из API (number), а выбранное значение нередко приходит из URL строкой ('2463' после
   * queryParams на /stats, /exam-results, /statistics): при строгом === выбранный учитель/школа
   * применялся к таблице, но в селекте не подсвечивался и чипом не показывался.
   */
  private sameValue(a: any, b: any): boolean {
    if (a === b) return true;
    if (a == null || b == null) return false;
    return String(a) === String(b);
  }

  private hasValue(optionValue: any): boolean {
    return Array.isArray(this.value) && this.value.some(v => this.sameValue(v, optionValue));
  }

  trackByValue(index: number, option: SelectOption): any {
    return option.value;
  }

  // ControlValueAccessor implementation
  writeValue(value: any): void {
    this.value = value;
  }

  registerOnChange(fn: any): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: any): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }
}