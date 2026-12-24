import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { StudentService } from '../../services/student.service';
import { ActivatedRoute, Params, Router, RouterModule } from '@angular/router';
import { StudentWithResult } from '../../../../core/models/student.model';
import { Error } from '../../../../core/models/error.model';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as XLSX from 'xlsx';
import { ExcelService } from '../../../../core/services/excel.service';
import { academicYearLabel, getCurrentAcademicYear } from '../../../../core/utils/academic-year.util';
import { gradeLabel } from '../../../../core/utils/grade-label.util';
import { levelBadgeClass } from '../../../../core/utils/level-badge.util';
import { formatScorePercentOrTotal } from '../../../../core/utils/score-percent.util';
import { SelectComponent } from '../../../../shared/components/ui/form-controls/select/select.component';
import { InputComponent } from '../../../../shared/components/ui/form-controls/input/input.component';
import { ResponseHandlerUtil } from '../../../../core/utils/response-handler.util';
import { LucideAngularModule, ArrowLeft, Download, Loader, Edit2, User, Trash2, ChevronDown, ChevronUp } from 'lucide-angular';
import { ButtonComponent } from '../../../../shared/components/ui/button/button.component';
import { Dialog } from '@angular/cdk/dialog';
import { ResultSectionComponent } from '../result-section/result-section.component';
import { ResultEditingDialogComponent } from '../result-editing/result-editing-dialog.component';
import { ExamResult } from '../../../../core/models/examResult.model';
import { ImageCropModalComponent } from '../../../../shared/components/modals/image-crop-modal/image-crop-modal.component';
import { AuthService } from '../../../../core/services/auth.service';
import { PermissionsService } from '../../../../core/services/permissions.service';
import { NavigationHistoryService } from '../../../../core/services/navigation-history.service';
import { ConfigService } from '../../../../core/services/config.service';
import { SnackBarService } from '../../../commonComponents/services/snack-bar.service';
import { ConfirmDialogComponent } from '../../../../shared/components/dialogs/confirm-dialog/confirm-dialog.component';
import { CertificateService } from '../../../certificates/services/certificate.service';
import {
    AwardCode,
    CERTIFICATE_AWARDS,
    CertificateAvailabilityMap,
    CertificateAwardMeta,
} from '../../../../core/models/certificate.model';
import { ProfileChangeService } from '../../../../core/services/profile-change.service';
import { ProfileChangeRequest } from '../../../../core/models/profile-change.model';
import { ProfileChangeBannerComponent } from '../../../../shared/components/profile/profile-change-banner/profile-change-banner.component';

@Component({
    selector: 'app-student-details',
    imports: [
        CommonModule,
        FormsModule,
        RouterModule,
        LucideAngularModule,
        ButtonComponent,
        InputComponent,
        ImageCropModalComponent,
        SelectComponent,
        ResultSectionComponent,
        ProfileChangeBannerComponent
    ],
    templateUrl: './student-details.component.html',
    styleUrl: './student-details.component.scss'
})
export class StudentDetailsComponent implements OnInit {
    @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

    studentId!: string;
    student!: StudentWithResult | null;
    prevPageSize: number = 10;
    prevPageIndex: number = 0;
    filterParams: any = {};
    source: string = 'students';
    isLoading: boolean = true;

    // Avatar functionality
    isAvatarHovered = false;
    isCropModalOpen = false;
    imageChangedEvent: any;
    isUploadingAvatar = false;

    // Фильтр «Əvvəlki siniflərin nəticələrinin göstər» — раскрываемые классы вместо старого
    // тоггла show/hide (П.10b). Можно раскрыть один класс, можно несколько.
    selectedPreviousGrades: number[] = [];

    // Sertifikat yükləmə — CERTIFICATES_TASK.md §9. Giriş = /students/:id-ə giriş,
    // ayrıca RBAC gate yoxdur (baxın certificate.model.ts).
    certificateAvailability: CertificateAvailabilityMap = {};
    // `${resultId}:${awardCode}` — bir nəticəyə bir neçə mükafat sertifikatı ola bilər,
    // hərəsinin öz yükləmə vəziyyəti olmalıdır.
    downloadingKey: string | null = null;
    readonly certificateAwards = CERTIFICATE_AWARDS;

    /** Модерация ФИО ученика (п.3 ТЗ 04.09.2026) — редактирует учитель ЭТОГО ученика, через
     *  ту же очередь профильных заявок, что и у школы/учителя/района (BASE_FIXES_TASK.md §2.4).
     *  Директор школы сюда не допущен — заказчик просил это право только для учителей. */
    editingStudentName = false;
    editedFullname = '';
    isSavingStudentName = false;
    pendingNameChange: ProfileChangeRequest | null = null;
    readonly studentNameFieldLabels: Record<string, string> = {
        fullname: 'Soyadı, adı, ata adı',
    };

    private get currentAcademicYear(): number {
        return getCurrentAcademicYear();
    }

    /**
     * YENI_DUZELISLER_2026-09-17 п.6c: "основная линия" профиля (заголовки, достижения, сводки,
     * экспорт) показывает только результаты базового типа экзамена — результаты "не основного"
     * типа уходят в отдельный свёрнутый блок (otherTypeResults, см. student-details.component.html).
     * examTypeIsBase !== false (не строго true) — старые строки без exam_type_id бэк уже
     * промаркировал как базовые (student.service.pg.ts::getResultsByStudentId, п.6a), но на всякий
     * случай трактуем "неизвестно" как "базовый", чтобы легаси-результаты не пропадали отовсюду.
     */
    get baseResults(): ExamResult[] {
        return (this.student?.results ?? []).filter(r => r.examTypeIsBase !== false);
    }

    /** YENI_DUZELISLER_2026-09-17 п.6c: результаты "не основного" типа — источник для блока
     *  "Digər imtahanlar üzrə nəticələri" внизу карточки. */
    get otherTypeResults(): ExamResult[] {
        return (this.student?.results ?? []).filter(r => r.examTypeIsBase === false);
    }

    /**
     * Результаты текущего учебного года — по result.academicYear (generated-колонка на бэке),
     * а не по result.year.
     *
     * П.10a исходил из того, что result.year — это год НАЧАЛА учебного года. Это неверно: year —
     * календарный год результата, и учебный год из него получается только вместе с месяцем
     * (сентябрь-декабрь → year, январь-июнь → year - 1). Из-за этого весенние результаты уезжали
     * на год вперёд: 1 сентября 2026 «текущим» стал показываться весь январь-июнь 2026, то есть
     * ПРОШЛЫЙ учебный год и прошлый класс ученика (жалоба заказчика 02.09.2026 — «sinfi tədris ili
     * üzrə deyil, illər üzrə verir»).
     */
    get currentResults(): ExamResult[] {
        // YENI_DUZELISLER_2026-09-17 п.6c: baseResults вместо student.results — "не основной" тип сюда не попадает.
        return this.baseResults.filter(r => r.academicYear === this.currentAcademicYear);
    }

    /**
     * «3-cü sinif · 2026/2027 tədris ili» in the heading of a results block. The grade is left out
     * when the results belong to several grades: such students exist (migration
     * 009_student_year_scores_single_grade) and one grade in the heading would be wrong for them.
     */
    private sectionSubtitle(results: ExamResult[], academicYear: number | null | undefined): string {
        const grades = new Set(results.map(r => r.grade).filter((g): g is number => g != null));
        const parts: string[] = [];
        if (grades.size === 1) parts.push(gradeLabel([...grades][0]));
        if (academicYear != null) parts.push(`${academicYearLabel(academicYear)} tədris ili`);
        return parts.join(' · ');
    }

    get currentResultsSubtitle(): string {
        return this.sectionSubtitle(this.currentResults, this.currentAcademicYear);
    }

    /** Heading of a results block: the exam type's name (one block holds many exams of a type). */
    examNameOf(results: ExamResult[]): string {
        return results.find(r => r.examTypeName)?.examTypeName || 'İmtahan';
    }

    /** Correct answers over all subjects. The template adds the exam's question count from the result
     *  itself: results before 2026/2027 have no question count per subject (null or 0). */
    disciplineTotal(result: ExamResult): string {
        const disciplines = result.disciplines ?? [];
        if (disciplines.length === 0) return '';
        const score = disciplines.reduce((sum, d) => sum + Number(d.score ?? 0), 0);
        return String(score);
    }

    /**
     * Классы для раскрытия: уникальные result.grade по строкам ВНЕ текущего учебного года,
     * по убыванию (П.10b).
     *
     * Критерий именно «год результата не текущий», а не «класс не равен текущему классу
     * ученика»: второгодник сидит в том же классе два года подряд, и при отборе по классу
     * его прошлогодние результаты выпадали разом отовсюду — в currentResults не попадали
     * (другой год), а в список раскрытия не предлагались (класс совпадает с текущим).
     * Здесь тот же предикат, что и в expandedResults, — списки обязаны сходиться.
     */
    get previousGradeOptions(): number[] {
        const grades = new Set<number>();
        // YENI_DUZELISLER_2026-09-17 п.6c: baseResults вместо student.results (см. currentResults).
        for (const r of this.baseResults) {
            if (r.grade != null && r.academicYear !== this.currentAcademicYear) grades.add(r.grade);
        }
        return [...grades].sort((a, b) => b - a);
    }

    get previousGradeSelectOptions(): { label: string; value: number }[] {
        return this.previousGradeOptions.map(g => ({ label: gradeLabel(g), value: g }));
    }

    /**
     * Expanded results, one block per grade and academic year (customer, 02.09.2026 and 24.12.2026):
     * a student who repeated a grade has two years of it, and each heading names a single year.
     * Grades and years go in descending order, results keep the backend's order (newest first).
     */
    get expandedResultGroups(): { key: string; subtitle: string; results: ExamResult[] }[] {
        return this.groupResults(this.expandedResults, r => `${r.grade}:${r.academicYear}`)
            .sort((a, b) =>
                (b.results[0].grade ?? 0) - (a.results[0].grade ?? 0)
                || (b.results[0].academicYear ?? 0) - (a.results[0].academicYear ?? 0));
    }

    private groupResults(results: ExamResult[], keyOf: (r: ExamResult) => string): { key: string; subtitle: string; results: ExamResult[] }[] {
        const byKey = new Map<string, ExamResult[]>();
        for (const r of results) {
            const key = keyOf(r);
            if (!byKey.has(key)) byKey.set(key, []);
            byKey.get(key)!.push(r);
        }
        return [...byKey.entries()]
            .map(([key, rows]) => ({ key, subtitle: this.sectionSubtitle(rows, rows[0].academicYear), results: rows }));
    }

    /** Строки раскрытых классов (кроме текущего года — он и так показан выше). */
    get expandedResults(): ExamResult[] {
        if (this.selectedPreviousGrades.length === 0) return [];
        const currentYear = this.currentAcademicYear;
        // YENI_DUZELISLER_2026-09-17 п.6c: baseResults вместо student.results (см. currentResults).
        return this.baseResults.filter(r =>
            r.grade != null && this.selectedPreviousGrades.includes(r.grade) && r.academicYear !== currentYear
        );
    }

    /** Всё, что сейчас видно на странице: текущий год + раскрытые классы (П.10c). */
    get visibleResults(): ExamResult[] {
        return [...this.currentResults, ...this.expandedResults];
    }

    // YENI_DUZELISLER_2026-09-17 п.6c: фильтр «İmtahan növü» блока «Digər imtahanlar üzrə
    // nəticələri» — пусто значит «все типы», тот же паттерн, что у selectedPreviousGrades.
    selectedOtherTypeIds: number[] = [];
    // Свёрнуто по умолчанию — заказчик: «не основная линия проекта».
    showOtherResults = false;

    /** Варианты фильтра — уникальные examTypeId/examTypeName из otherTypeResults, по имени. */
    get otherTypeOptions(): { label: string; value: number }[] {
        const byId = new Map<number, string>();
        for (const r of this.otherTypeResults) {
            if (r.examTypeId != null && !byId.has(r.examTypeId)) byId.set(r.examTypeId, r.examTypeName ?? '');
        }
        return [...byId.entries()]
            .map(([value, label]) => ({ value, label }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }

    /** Blocks of «Digər imtahanlar üzrə nəticələr»: one per exam type and academic year, so that the
     *  heading can name the grade and the year. Types by name, years newest first. */
    get otherResultGroups(): { key: string; title: string; subtitle: string; results: ExamResult[] }[] {
        const filtered = this.otherTypeResults.filter(r => r.examTypeId != null
            && (this.selectedOtherTypeIds.length === 0 || this.selectedOtherTypeIds.includes(r.examTypeId)));
        return this.groupResults(filtered, r => `${r.examTypeId}:${r.academicYear}`)
            .map(g => ({ ...g, title: g.results[0].examTypeName ?? '' }))
            .sort((a, b) => a.title.localeCompare(b.title)
                || (b.results[0].academicYear ?? 0) - (a.results[0].academicYear ?? 0));
    }

    trackByResultId(_: number, result: ExamResult): number { return result.id; }

    /** YENI_DUZELISLER_2026-09-17 п.2: цвета пилле как на обложке лендинга/metodika. */
    levelBadgeClass(level: string | null | undefined): string {
        return levelBadgeClass(level);
    }

    /** YENI_DUZELISLER_2026-09-17 п.5: "Bal faizi" — процент, если бэк посчитал scorePercent, иначе сырой балл. */
    formatScorePercentOrTotal(result: ExamResult): string {
        return formatScorePercentOrTotal(result);
    }

    // Icons
    readonly ArrowLeft = ArrowLeft;
    readonly Download = Download;
    readonly Loader = Loader;
    readonly Edit2 = Edit2;
    readonly User = User;
    readonly Trash2 = Trash2;
    readonly ChevronDown = ChevronDown;
    readonly ChevronUp = ChevronUp;

    private destroyRef = inject(DestroyRef);

    constructor(
        private studentService: StudentService,
        private route: ActivatedRoute,
        private router: Router,
        private excelService: ExcelService,
        private dialog: Dialog,
        private authService: AuthService,
        public permissions: PermissionsService,
        private navigationHistory: NavigationHistoryService,
        private snackBarService: SnackBarService,
        private configService: ConfigService,
        private certificateService: CertificateService,
        private profileChangeService: ProfileChangeService
    ) { }

    ngOnInit(): void {
        this.route.params.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
            this.studentId = params['id']!;
            this.loadStudent();
        });

        this.route.queryParams.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params: Params) => {
            this.prevPageSize = params['pageSize'] ? +params['pageSize'] : this.prevPageSize;
            this.prevPageIndex = params['pageIndex'] ? +params['pageIndex'] : this.prevPageIndex;
            this.filterParams = params;
            this.source = params['source'] || 'students'
        });

        //console.log('queryParams.filterParams', this.filterParams);
    }

    private loadStudent(): void {
        this.isLoading = true;
        this.studentService.getStudentById(this.studentId).subscribe({
            next: (response) => {
                this.student = ResponseHandlerUtil.extractData<StudentWithResult>(response);
                this.isLoading = false;
                this.autoExpandLastGradeIfCurrentYearEmpty();
                if (this.student) this.loadCertificateAvailability(this.student.id);
                this.loadPendingNameChange();
            },
            error: (error: Error) => {
                console.error('Şagirdin alınmasında xəta!', error.error);
                this.student = null;
                this.isLoading = false;
            }
        });
    }

    /**
     * Если за текущий учебный год результатов нет вообще (сентябрь, экзамены ещё не проводились),
     * сразу раскрываем последний класс — иначе карточка выглядит пустой, а вся история спрятана
     * за фильтром, и это читается как «данные пропали». Фильтр остаётся управляемым: раскрытый
     * класс видно в селекте, его можно снять или добавить другие.
     */
    private autoExpandLastGradeIfCurrentYearEmpty(): void {
        if (this.currentResults.length > 0 || this.selectedPreviousGrades.length > 0) return;
        const [lastGrade] = this.previousGradeOptions;
        if (lastGrade != null) this.selectedPreviousGrades = [lastGrade];
    }

    private loadCertificateAvailability(studentId: number): void {
        this.certificateService.availabilityForStudent(studentId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (availability) => (this.certificateAvailability = availability),
            // Sertifikat mövcudluğu ikinci dərəcəli məlumatdır — xəta olsa da səhifə işləməyə davam edir,
            // sadəcə "Sertifikatı yüklə" düymələri görünmür.
            error: () => (this.certificateAvailability = {}),
        });
    }

    availableAwardsFor(resultId: number): CertificateAwardMeta[] {
        const perAward = this.certificateAvailability[resultId];
        if (!perAward) return [];
        return this.certificateAwards.filter((a) => perAward[a.code]?.available);
    }

    isDownloading(resultId: number, awardCode: AwardCode): boolean {
        return this.downloadingKey === `${resultId}:${awardCode}`;
    }

    downloadCertificate(resultId: number, awardCode: AwardCode): void {
        if (this.downloadingKey) return;
        const key = `${resultId}:${awardCode}`;
        this.downloadingKey = key;
        this.certificateService.downloadForResult(resultId, awardCode).subscribe({
            next: (blob) => {
                this.downloadingKey = null;
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `sertifikat-${resultId}-${awardCode}.pdf`;
                a.click();
                URL.revokeObjectURL(url);
            },
            error: (err) => {
                this.downloadingKey = null;
                const status = err?.status;
                const message =
                    status === 409
                        ? 'Bu pillə üçün sertifikat şablonu hələ yüklənməyib'
                        : status === 410
                          ? 'Bu sertifikat ləğv edilib'
                          : status === 404
                            ? 'Bu nəticə üçün sertifikat mövcud deyil'
                            : 'Sertifikat yüklənərkən xəta baş verdi';
                this.snackBarService.show(message, 'error');
            },
        });
    }

    /** Возврат туда, откуда пришли (26.08.2026, п.2) — раньше всегда падал на общий список
     *  учеников/статистики, даже если пришли с главной учителя/директора.
     *
     *  YENI_DUZELISLER_2026-09-17 п.9c: раньше при заходе с фильтрами в query-параметрах мы
     *  намеренно ОБХОДИЛИ историю браузера — у /stats в собственном URL фильтров не было (они жили
     *  только в состоянии компонента), и Location.back() отдавал голый /stats, сбрасывая фильтр
     *  (жалоба заказчика 01.09.2026). После п.9b /stats сам держит текущие фильтры в URL
     *  (stats.component.ts::syncFiltersToUrl()), так что Location.back() теперь восстановит их
     *  сам — условие `!hasFilterParams` больше не нужно, историю используем всегда, когда она есть.
     *  Явная навигация с filterParams остаётся фолбэком на случай прямого захода по ссылке или F5,
     *  когда истории SPA нет. */
    goBack(): void {
        if (this.navigationHistory.canGoBack()) {
            this.navigationHistory.back();
            return;
        }
        const backUrl = this.source === 'stats' ? '/stats' : this.source === 'type-ratings' ? '/type-ratings' : this.source === 'exam-results' ? '/exam-results' : '/students';
        this.router.navigate([backUrl], { queryParams: this.filterParams });
    }

    /** Blocks of other exam types that are on the screen: none while the section is collapsed. */
    private get visibleOtherGroups(): { results: ExamResult[] }[] {
        return this.showOtherResults ? this.otherResultGroups : [];
    }

    get hasResultsToExport(): boolean {
        return this.visibleResults.length > 0 || this.visibleOtherGroups.length > 0;
    }

    /**
     * The only export button: exactly what is on the screen (customer, 24.12.2026). The current year
     * plus the expanded grades go on the first sheet, then one sheet per other exam type if that
     * section is open. Separate sheets because the subjects differ by type, and in a shared table a
     * subject the exam does not have would show up as 0.
     */
    exportToExcel(): void {
        if (!this.hasResultsToExport) return;
        const workbook = XLSX.utils.book_new();
        if (this.visibleResults.length > 0) {
            this.appendResultsSheet(workbook, this.examNameOf(this.visibleResults), this.visibleResults);
        }
        const byType = new Map<number, ExamResult[]>();
        for (const { results } of this.visibleOtherGroups) {
            const typeId = results[0].examTypeId!;
            byType.set(typeId, [...(byType.get(typeId) ?? []), ...results]);
        }
        for (const results of byType.values()) {
            this.appendResultsSheet(workbook, this.examNameOf(results), results);
        }
        XLSX.writeFile(workbook, `${this.student?.code}.xlsx`);
    }

    private appendResultsSheet(workbook: XLSX.WorkBook, name: string, results: ExamResult[]): void {
        const sheet = XLSX.utils.json_to_sheet(this.excelService.formatStudentDetailsData(this.student!, results));
        // OOXML forbids : \ / ? * [ ] in a sheet name and limits it to 31 characters; otherwise
        // book_append_sheet throws. The last argument numbers a repeated name; 28 leaves room for it.
        XLSX.utils.book_append_sheet(workbook, sheet, name.replace(/[:\\/?*[\]]/g, '-').slice(0, 28), true);
    }

    /**
     * Форматирует достижения студента — делегирует в ExcelService, где раньше эта же логика
     * жила ещё раз буква-в-букву (IMTAHAN_NOVLERI_TASK.md §6, строки 356-367 старой версии).
     */
    formatStudentAchievements(result: any): string {
        return this.excelService.formatStudentAchievements(result);
    }

    /**
     * Opens the edit dialog for a student result
     */
    onEditResult(result: ExamResult): void {
        const dialogRef = this.dialog.open<any>(ResultEditingDialogComponent, {
            width: '900px',
            disableClose: false,
            data: {
                result,
                canDelete: true
            }
        });

        dialogRef.closed.subscribe((response: { action: string, data?: Partial<ExamResult> } | undefined) => {
            if (response?.action === 'save' && response.data) {
                this.updateResult(result.id, response.data);
            } else if (response?.action === 'delete') {
                this.deleteResult(result.id);
            }
        });
    }

    /**
     * Updates a student result via API
     */
    private updateResult(resultId: string | number, editedResult: Partial<ExamResult>): void {
        this.studentService.updateStudentResult(resultId, editedResult).subscribe({
            next: () => {
                console.log('Nəticə uğurla yeniləndi');
                this.loadStudent(); // Reload to show updated data
            },
            error: (error: Error) => {
                console.error('Nəticənin yenilənməsində xəta!', error);
            }
        });
    }

    /**
     * Deletes a student result via API
     */
    private deleteResult(resultId: string | number): void {
        this.studentService.deleteStudentResult(resultId).subscribe({
            next: () => {
                console.log('Nəticə uğurla silindi');
                this.loadStudent(); // Reload to show updated data
            },
            error: (error: Error) => {
                console.error('Nəticənin silinməsində xəta!', error);
            }
        });
    }

    get canEditResults(): boolean {
        const currentUser = this.authService.getCurrentUserValue();
        return currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
    }

    /** ФИО ученика правит только его учитель (п.3 ТЗ 04.09.2026, согласовано 05.09.2026) — не
     *  директор школы и не через RBAC-таблицу (canEditStudents у роли teacher по-прежнему false,
     *  прямое редактирование ученика ему запрещено, это отдельный путь через модерацию). */
    get canEditStudentName(): boolean {
        const user = this.authService.getCurrentUserValue();
        return user?.role === 'teacher' && String(user.profile?.entityId) === String(this.student?.teacher?.id ?? '');
    }

    private loadPendingNameChange(): void {
        if (!this.canEditStudentName || !this.student) return;
        this.profileChangeService.current('student', this.student.id)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: (pending) => { this.pendingNameChange = pending; },
                error: () => { this.pendingNameChange = null; }
            });
    }

    startEditStudentName(): void {
        if (!this.student) return;
        this.editedFullname = this.pendingNameChange?.payload['fullname'] ?? this.student.fullname ?? '';
        this.editingStudentName = true;
    }

    cancelEditStudentName(): void {
        this.editingStudentName = false;
    }

    saveStudentName(): void {
        if (!this.student) return;
        this.isSavingStudentName = true;
        this.studentService.updateStudentProfile(this.student.id, {
            fullname: this.editedFullname.trim(),
        })
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: (result) => {
                    this.isSavingStudentName = false;
                    this.editingStudentName = false;
                    if (result.applied) {
                        if (this.student) this.student = { ...this.student, ...result.entity };
                        this.pendingNameChange = null;
                        this.snackBarService.show('Profil uğurla yeniləndi', 'success');
                    } else {
                        this.pendingNameChange = result.pendingRequest;
                        this.profileChangeService.refreshPendingCount();
                        this.snackBarService.show('Məlumatlar admin təsdiqinə göndərildi', 'success');
                    }
                },
                error: () => {
                    this.isSavingStudentName = false;
                    this.snackBarService.show('Göndərilərkən xəta baş verdi', 'error');
                }
            });
    }

    // Avatar methods
    /** Ставить/убирать фото ученику: админ-роли, его учитель, директор его школы. Раньше это
     *  делалось с карточки в сетке на главной учителя/директора — переехало сюда
     *  (26.08.2026, п.1). Права проверяются через RBAC-хелпер, а не списком ролей руками —
     *  матрица прав одна на всё приложение (core/config/rbac.config.ts). */
    get canEditAvatar(): boolean {
        if (this.permissions.isAdmin()) return true;
        if (!this.permissions.canShowUI('canManageStudentPhotos')) return false;

        const user = this.authService.getCurrentUserValue();
        if (user?.role === 'teacher') {
            return String(user.profile?.entityId) === String(this.student?.teacher?.id ?? '');
        }
        if (user?.role === 'schoolDirector') {
            return String(user.profile?.entityId) === String(this.student?.school?.id ?? '');
        }
        return false;
    }

    get avatarUrl(): string | null {
        return this.configService.resolveAssetUrl(this.student?.avatarUrl);
    }

    onAvatarHover(state: boolean): void {
        this.isAvatarHovered = state;
    }

    openAvatarUpload(): void {
        if (!this.canEditAvatar) return;
        this.fileInput.nativeElement.click();
    }

    onFileSelected(event: any): void {
        if (event.target.files && event.target.files.length > 0) {
            const file = event.target.files[0];

            // Check file size (10MB)
            if (file.size > 10 * 1024 * 1024) {
                this.snackBarService.show('Fayl ölçüsü 10MB-dan böyük ola bilməz', 'error');
                return;
            }

            // Check file type
            if (!['image/jpeg', 'image/jpg', 'image/png'].includes(file.type)) {
                this.snackBarService.show('Yalnız JPEG, JPG və PNG formatları qəbul edilir', 'error');
                return;
            }

            this.imageChangedEvent = event;
            this.isCropModalOpen = true;
        }
    }

    closeCropModal(): void {
        this.isCropModalOpen = false;
        this.imageChangedEvent = null;
        // Reset file input
        if (this.fileInput) {
            this.fileInput.nativeElement.value = '';
        }
    }

    onAvatarSave(croppedImage: Blob): void {
        if (!this.student) return;

        this.isUploadingAvatar = true;
        const formData = new FormData();
        formData.append('avatar', croppedImage, 'avatar.jpg');

        this.studentService.uploadAvatar(this.student.id, formData).subscribe({
            next: (response) => {
                if (this.student) {
                    this.student.avatarUrl = response.avatarUrl;
                }
                this.snackBarService.show('Şəkil uğurla yükləndi', 'success');
                this.closeCropModal();
                this.isUploadingAvatar = false;
            },
            error: (error) => {
                console.error('Şəkil yüklənərkən xəta:', error);
                this.snackBarService.show('Şəkil yüklənərkən xəta baş verdi', 'error');
                this.isUploadingAvatar = false;
            }
        });
    }

    deleteAvatar(): void {
        if (!this.student || !this.canEditAvatar) return;

        const confirmRef = this.dialog.open<any>(ConfirmDialogComponent, {
            width: '400px',
            data: {
                title: 'Silinməyə razılıq',
                text: 'Şəkli silmək istədiyinizə əminsiniz?'
            }
        });

        confirmRef.closed.subscribe((confirmed: boolean) => {
            if (confirmed) {
                this.studentService.deleteAvatar(this.student!.id).subscribe({
                    next: () => {
                        if (this.student) {
                            this.student.avatarUrl = undefined;
                        }
                        this.snackBarService.show('Şəkil uğurla silindi', 'success');
                    },
                    error: (error) => {
                        console.error('Şəkil silinərkən xəta:', error);
                        this.snackBarService.show('Şəkil silinərkən xəta baş verdi', 'error');
                    }
                });
            }
        });
    }
}
