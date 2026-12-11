import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { CertificateTemplatesListComponent } from './certificate-templates-list.component';
import { CertificateService } from '../../services/certificate.service';
import { ConfigService } from '../../../../core/services/config.service';
import { ToastService } from '../../../../shared/components/ui/toast/toast.service';
import { CertificateField, CertificateTemplate } from '../../../../core/models/certificate.model';

describe('CertificateTemplatesListComponent', () => {
    let fixture: ComponentFixture<CertificateTemplatesListComponent>;
    let service: jasmine.SpyObj<CertificateService>;
    let router: jasmine.SpyObj<Router>;

    const template = (id: number, levelCode: string, active: boolean): CertificateTemplate => ({
        id,
        awardCode: 'developing_student',
        levelCode,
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
});
