import { Component, OnInit, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin, switchMap } from 'rxjs';
import { LucideAngularModule, Award, Plus, Pencil, Power, PowerOff, ImageOff } from 'lucide-angular';
import { SelectComponent, SelectOption } from '../../../../shared/components/ui/form-controls/select/select.component';
import { InputComponent } from '../../../../shared/components/ui/form-controls/input/input.component';
import { ModalComponent, ModalButton } from '../../../../shared/components/ui/modal/modal.component';
import { ToastService } from '../../../../shared/components/ui/toast/toast.service';
import { ConfigService } from '../../../../core/services/config.service';
import { ExamTypeService } from '../../../exam-types/services/exam-type.service';
import { ExamType } from '../../../../core/models/examType.model';
import { CertificateService } from '../../services/certificate.service';
import {
    CERTIFICATE_AWARDS,
    CertificateTemplate,
    DEVELOPING_STUDENT_AWARD,
} from '../../../../core/models/certificate.model';

interface TemplateSlot {
    awardCode: string;
    awardLabel: string;
    levelCode: string | null;
    levelLabel: string;
    template: CertificateTemplate | null;
    /** Type view only: the common template that is used while the type has no own one. */
    commonTemplate: CertificateTemplate | null;
    /** Type view only: the award is switched off for the exam type, the slot is not clickable. */
    unavailable: boolean;
}

const REPUBLIC_AWARD_CODE = 'republic_wide_student_of_the_month';
const SELECTED_EXAM_TYPE_KEY = 'certificateTemplates:examTypeId';

@Component({
    selector: 'app-certificate-templates-list',
    imports: [CommonModule, FormsModule, LucideAngularModule, SelectComponent, InputComponent, ModalComponent],
    templateUrl: './certificate-templates-list.component.html',
    styleUrl: './certificate-templates-list.component.scss',
})
export class CertificateTemplatesListComponent implements OnInit {
    @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

    readonly Award = Award;
    readonly Plus = Plus;
    readonly Pencil = Pencil;
    readonly Power = Power;
    readonly PowerOff = PowerOff;
    readonly ImageOff = ImageOff;

    slots: TemplateSlot[] = [];
    isLoading = true;

    examTypes: ExamType[] = [];
    /** null = «Ümumi» (common templates). */
    selectedExamTypeId: number | null = Number(sessionStorage.getItem(SELECTED_EXAM_TYPE_KEY)) || null;
    private allTemplates: CertificateTemplate[] = [];

    isCreateModalOpen = false;
    createAwardCode: string = DEVELOPING_STUDENT_AWARD;
    createLevelCode: string | null = null;
    createName = '';
    selectedFile: File | null = null;
    isSaving = false;

    deactivateTarget: CertificateTemplate | null = null;
    activatingId: number | null = null;

    readonly awardOptions: SelectOption[] = CERTIFICATE_AWARDS.map((a) => ({ value: a.code, label: a.label }));

    // Пилля выбирается только у наград с градацией (developing_student) — у остальных
    // один слот без пилле, показывать "Pillə" незачем.
    get createLevelOptions(): SelectOption[] {
        const award = CERTIFICATE_AWARDS.find((a) => a.code === this.createAwardCode);
        return (award?.levels ?? []).filter((l) => l.code !== null).map((l) => ({ value: l.code, label: l.label }));
    }

    get showLevelSelect(): boolean {
        return this.createLevelOptions.length > 0;
    }

    get selectedExamType(): ExamType | null {
        return this.examTypes.find((t) => t.id === this.selectedExamTypeId) ?? null;
    }

    get subtitleText(): string {
        return this.selectedExamType
            ? 'Bu imtahan növü üçün ayrıca şablonlar. Ayrıca şablon yoxdursa, ümumi şablon istifadə olunur.'
            : 'Hər pillə üçün şablon şəkli yükləyin və sahələrin yerini konstruktorda tənzimləyin. Öz şablonu olmayan bütün imtahan növləri üçün istifadə olunur.';
    }

    get createSubtitle(): string {
        return `${this.selectedExamType?.nameAz ?? 'Ümumi'}`;
    }

    templateCount(examTypeId: number): number {
        return this.allTemplates.filter((t) => t.examTypeId === examTypeId).length;
    }

    selectExamType(examTypeId: number | null): void {
        this.selectedExamTypeId = examTypeId;
        // Kept for the browser tab, so coming back from the editor lands on the same exam type.
        sessionStorage.setItem(SELECTED_EXAM_TYPE_KEY, examTypeId === null ? '' : String(examTypeId));
        this.slots = this.buildSlots(this.allTemplates);
    }

    constructor(
        private certificateService: CertificateService,
        private examTypeService: ExamTypeService,
        private configService: ConfigService,
        private toast: ToastService,
        private router: Router
    ) {}

    ngOnInit(): void {
        this.load();
    }

    private load(): void {
        this.isLoading = true;
        forkJoin({
            templates: this.certificateService.listTemplates(),
            examTypes: this.examTypeService.getExamTypes(),
        }).subscribe({
            next: ({ templates, examTypes }) => {
                this.examTypes = examTypes
                    .filter((t) => t.active)
                    .sort((a, b) => a.sortOrder - b.sortOrder || a.nameAz.localeCompare(b.nameAz, 'az'));
                if (this.selectedExamTypeId !== null && !this.selectedExamType) this.selectedExamTypeId = null;
                this.allTemplates = templates;
                this.slots = this.buildSlots(templates);
                this.isLoading = false;
            },
            error: () => {
                this.toast.show('Şablonlar yüklənərkən xəta baş verdi', 'error');
                this.isLoading = false;
            },
        });
    }

    private buildSlots(templates: CertificateTemplate[]): TemplateSlot[] {
        const slots: TemplateSlot[] = [];
        for (const award of CERTIFICATE_AWARDS) {
            for (const level of award.levels) {
                const find = (examTypeId: number | null) =>
                    templates.find(
                        (t) => t.awardCode === award.code && t.levelCode === level.code && t.examTypeId === examTypeId
                    ) ?? null;
                const template = find(this.selectedExamTypeId);
                slots.push({
                    awardCode: award.code,
                    awardLabel: award.label,
                    levelCode: level.code,
                    levelLabel: level.label,
                    template,
                    commonTemplate:
                        this.selectedExamTypeId !== null && !template && find(null)?.active ? find(null) : null,
                    unavailable:
                        this.selectedExamTypeId !== null &&
                        award.code === REPUBLIC_AWARD_CODE &&
                        this.selectedExamType?.republicCertificateEnabled === false,
                });
            }
        }
        return slots;
    }

    imageUrl(template: CertificateTemplate): string | null {
        return this.configService.resolveAssetUrl(template.imagePath);
    }

    openEditor(slot: TemplateSlot): void {
        if (slot.unavailable) return;
        if (slot.template) {
            this.router.navigate(['/admin/certificates', slot.template.id]);
        } else {
            this.openCreateModal(slot);
        }
    }

    openCreateModal(slot: TemplateSlot): void {
        this.createAwardCode = slot.awardCode;
        this.createLevelCode = slot.levelCode;
        this.createName =
            `${slot.awardLabel} — ${slot.levelLabel}` +
            (this.selectedExamType ? ` — ${this.selectedExamType.nameAz}` : '');
        this.selectedFile = null;
        this.isCreateModalOpen = true;
    }

    onFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        this.selectedFile = input.files?.[0] ?? null;
    }

    get createModalButtons(): ModalButton[] {
        return [
            { label: 'Ləğv et', variant: 'outline', action: () => (this.isCreateModalOpen = false) },
            {
                label: 'Yarat',
                variant: 'primary',
                loading: this.isSaving,
                disabled: !this.selectedFile || !this.createName.trim(),
                action: () => this.submitCreate(),
            },
        ];
    }

    submitCreate(): void {
        if (!this.selectedFile || !this.createName.trim()) return;
        this.isSaving = true;
        this.certificateService
            .createTemplate({
                awardCode: this.createAwardCode,
                levelCode: this.createLevelCode || null,
                name: this.createName.trim(),
                image: this.selectedFile,
                examTypeId: this.selectedExamTypeId,
            })
            .subscribe({
                next: (template) => {
                    this.isSaving = false;
                    this.isCreateModalOpen = false;
                    this.toast.show('Şablon yaradıldı', 'success');
                    this.router.navigate(['/admin/certificates', template.id]);
                },
                error: (err) => {
                    this.isSaving = false;
                    this.toast.show(err?.error?.message || 'Şablon yaradılarkən xəta baş verdi', 'error');
                },
            });
    }

    confirmDeactivate(template: CertificateTemplate, event: Event): void {
        event.stopPropagation();
        this.deactivateTarget = template;
    }

    get deactivateModalButtons(): ModalButton[] {
        return [
            { label: 'Ləğv et', variant: 'outline', action: () => (this.deactivateTarget = null) },
            { label: 'Deaktiv et', variant: 'danger', action: () => this.doDeactivate() },
        ];
    }

    // The backend never drops a template (issued certificates reference it): DELETE only sets active=false.
    private doDeactivate(): void {
        if (!this.deactivateTarget) return;
        const id = this.deactivateTarget.id;
        this.certificateService.deleteTemplate(id).subscribe({
            next: () => {
                this.toast.show('Şablon deaktiv edildi', 'success');
                this.deactivateTarget = null;
                this.load();
            },
            error: () => {
                this.toast.show('Şablon deaktiv edilərkən xəta baş verdi', 'error');
                this.deactivateTarget = null;
            },
        });
    }

    activate(template: CertificateTemplate, event: Event): void {
        event.stopPropagation();
        if (this.activatingId !== null) return;
        this.activatingId = template.id;
        // PUT replaces the layout together with the flag, so send back a fresh copy of it:
        // the list may be stale if the layout was edited in another tab.
        this.certificateService
            .getTemplate(template.id)
            .pipe(switchMap((fresh) => this.certificateService.updateTemplateFields(fresh.id, fresh.fields, true)))
            .subscribe({
                next: () => {
                    this.activatingId = null;
                    this.toast.show('Şablon aktivləşdirildi', 'success');
                    this.load();
                },
                error: () => {
                    this.activatingId = null;
                    this.toast.show('Şablon aktivləşdirilərkən xəta baş verdi', 'error');
                },
            });
    }
}
