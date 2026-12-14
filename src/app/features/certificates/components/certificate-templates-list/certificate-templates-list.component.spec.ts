import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { CertificateTemplatesListComponent } from './certificate-templates-list.component';
import { CertificateService } from '../../services/certificate.service';
import { ExamTypeService } from '../../../exam-types/services/exam-type.service';
import { ExamType } from '../../../../core/models/examType.model';
import { ConfigService } from '../../../../core/services/config.service';
import { ToastService } from '../../../../shared/components/ui/toast/toast.service';
import { CertificateField, CertificateTemplate } from '../../../../core/models/certificate.model';

describe('CertificateTemplatesListComponent', () => {
    let fixture: ComponentFixture<CertificateTemplatesListComponent>;
    let service: jasmine.SpyObj<CertificateService>;
    let router: jasmine.SpyObj<Router>;

    const examType = { id: 7, nameAz: 'İngilis dili', active: true, sortOrder: 1, republicCertificateEnabled: false } as ExamType;

    const template = (id: number, levelCode: string, active: boolean, examTypeId: number | null = null): CertificateTemplate => ({
        id,
        awardCode: 'developing_student',
        levelCode,
        examTypeId,
        name: `İnkişaf edən şagird — ${levelCode}`,
        imagePath: '',
        imageWidth: 2480,
        imageHeight: 3508,
        femaleImagePath: null,
        fields: [],
        active,
        createdAt: '',
        updatedAt: '',
    });

    const buttons = (text: string): HTMLButtonElement[] =>
        Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).filter((b) =>
            (b.textContent + (b.title ?? '')).includes(text)
        );

    beforeEach(() => {
        // The component remembers the selected exam type per browser tab; tests must not inherit it.
        sessionStorage.removeItem('certificateTemplates:examTypeId');
        service = jasmine.createSpyObj('CertificateService', [
            'listTemplates',
            'getTemplate',
            'updateTemplateFields',
            'deleteTemplate',
        ]);
        router = jasmine.createSpyObj('Router', ['navigate']);
        service.listTemplates.and.returnValue(of([template(1, 'D', false), template(2, 'C', true)]));

        TestBed.configureTestingModule({
            imports: [CertificateTemplatesListComponent],
            providers: [
                provideNoopAnimations(),
                { provide: CertificateService, useValue: service },
                { provide: Router, useValue: router },
                { provide: ExamTypeService, useValue: { getExamTypes: () => of([examType]) } },
                { provide: ConfigService, useValue: { resolveAssetUrl: () => null } },
                { provide: ToastService, useValue: jasmine.createSpyObj('ToastService', ['show']) },
            ],
        });
        fixture = TestBed.createComponent(CertificateTemplatesListComponent);
        fixture.detectChanges();
    });

    it('marks only the inactive template and offers to activate it', () => {
        expect(fixture.nativeElement.textContent).toContain('Deaktiv');
        expect(buttons('Aktivləşdir').length).toBe(1);
        expect(buttons('Deaktiv et').length).toBe(1);
    });

    it('activates with the fresh layout, without opening the editor', () => {
        const fields = [{ type: 'qr' } as unknown as CertificateField];
        service.getTemplate.and.returnValue(of({ ...template(1, 'D', false), fields }));
        service.updateTemplateFields.and.returnValue(of(template(1, 'D', true)));
        service.listTemplates.and.returnValue(of([template(1, 'D', true), template(2, 'C', true)]));

        buttons('Aktivləşdir')[0].click();
        fixture.detectChanges();

        expect(service.updateTemplateFields).toHaveBeenCalledOnceWith(1, fields, true);
        expect(router.navigate).not.toHaveBeenCalled();
        expect(buttons('Aktivləşdir').length).toBe(0);
    });

    it('deactivates only after confirmation', () => {
        service.deleteTemplate.and.returnValue(of(undefined));
        buttons('Deaktiv et')[0].click();
        fixture.detectChanges();
        expect(service.deleteTemplate).not.toHaveBeenCalled();

        fixture.componentInstance.deactivateModalButtons[1].action();
        expect(service.deleteTemplate).toHaveBeenCalledOnceWith(2);
    });

    it('uses the exam type own template in a type view, not the common one', () => {
        service.listTemplates.and.returnValue(of([template(1, 'D', true), template(2, 'D', true, 7)]));
        fixture.componentInstance.ngOnInit();
        fixture.componentInstance.selectExamType(7);
        fixture.detectChanges();

        const slot = fixture.componentInstance.slots.find((s) => s.awardCode === 'developing_student' && s.levelCode === 'D')!;
        expect(slot.template?.id).toBe(2);
        expect(slot.commonTemplate).toBeNull();

        // A level without an own template falls back to the dimmed common one, if it exists.
        service.listTemplates.and.returnValue(of([template(1, 'D', true)]));
        fixture.componentInstance.ngOnInit();
        const fallback = fixture.componentInstance.slots.find((s) => s.levelCode === 'D')!;
        expect(fallback.template).toBeNull();
        expect(fallback.commonTemplate?.id).toBe(1);
    });
});
