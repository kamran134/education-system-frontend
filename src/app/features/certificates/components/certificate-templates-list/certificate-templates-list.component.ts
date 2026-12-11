import { Component, OnInit, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { switchMap } from 'rxjs';
import { LucideAngularModule, Award, Plus, Pencil, Power, PowerOff, ImageOff } from 'lucide-angular';
import { SelectComponent, SelectOption } from '../../../../shared/components/ui/form-controls/select/select.component';
import { InputComponent } from '../../../../shared/components/ui/form-controls/input/input.component';
import { ModalComponent, ModalButton } from '../../../../shared/components/ui/modal/modal.component';
import { ToastService } from '../../../../shared/components/ui/toast/toast.service';
import { ConfigService } from '../../../../core/services/config.service';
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
}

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

    constructor(
        private certificateService: CertificateService,
        private configService: ConfigService,
        private toast: ToastService,
        private router: Router
    ) {}

    ngOnInit(): void {
        this.load();
    }

    private load(): void {
        this.isLoading = true;
        this.certificateService.listTemplates().subscribe({
            next: (templates) => {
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
                const template =
                    templates.find((t) => t.awardCode === award.code && t.levelCode === level.code) ?? null;
                slots.push({
                    awardCode: award.code,
                    awardLabel: award.label,
                    levelCode: level.code,
                    levelLabel: level.label,
                    template,
                });
            }
        }
        return slots;
    }

    imageUrl(template: CertificateTemplate): string | null {
        return this.configService.resolveAssetUrl(template.imagePath);
    }

    openEditor(slot: TemplateSlot): void {
        if (slot.template) {
            this.router.navigate(['/admin/certificates', slot.template.id]);
        } else {
            this.openCreateModal(slot);
        }
    }

    openCreateModal(slot: TemplateSlot): void {
        this.createAwardCode = slot.awardCode;
        this.createLevelCode = slot.levelCode;
        this.createName = `${slot.awardLabel} — ${slot.levelLabel}`;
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
