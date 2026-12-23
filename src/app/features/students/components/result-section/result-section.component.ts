import { Component, Input } from '@angular/core';
import { ClipboardList, LucideAngularModule } from 'lucide-angular';

export type ResultSectionTone = 'current' | 'previous' | 'other';

/** Solid fills: the dark theme overrides the pale bg-*-50 utilities, these read the same in both. */
const TONE_CLASSES: Record<ResultSectionTone, { frame: string; header: string }> = {
    current: { frame: 'border-primary-600', header: 'bg-primary-600' },
    previous: { frame: 'border-teal-700', header: 'bg-teal-700' },
    other: { frame: 'border-violet-600', header: 'bg-violet-600' },
};

/** Framed block of a student's results with a coloured «<İmtahanın adı> nəticələri» heading
 *  (customer request 23.12.2026). The projected content is the results table. */
@Component({
    selector: 'app-result-section',
    imports: [LucideAngularModule],
    template: `
    <section class="overflow-hidden rounded-lg border" [class]="classes.frame">
      <header class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-white" [class]="classes.header">
        <lucide-icon [img]="ClipboardList" [size]="20" class="h-5 w-5 flex-shrink-0"></lucide-icon>
        <h3 class="min-w-0 text-base font-semibold">{{ examName }} nəticələri</h3>
        @if (subtitle) {
          <span class="rounded-full bg-black/20 px-2.5 py-0.5 text-xs font-medium sm:ml-auto">{{ subtitle }}</span>
        }
      </header>
      <div class="overflow-x-auto">
        <ng-content></ng-content>
      </div>
    </section>
  `,
    styles: [`:host { display: block; }`]
})
export class ResultSectionComponent {
    @Input({ required: true }) examName!: string;
    @Input() subtitle = '';
    @Input() tone: ResultSectionTone = 'current';

    readonly ClipboardList = ClipboardList;

    get classes(): { frame: string; header: string } {
        return TONE_CLASSES[this.tone];
    }
}
