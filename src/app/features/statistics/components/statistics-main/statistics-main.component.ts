import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { StatisticsService } from '../../services/statistics.service';
import { DistrictService } from '../../../districts/services/district.service';
import { SchoolService } from '../../../schools/services/school.service';
import { TeacherService } from '../../../teachers/services/teacher.service';
import { ExamTypeService } from '../../../exam-types/services/exam-type.service';
import { StatisticsFilter, StatisticsResponse, InkishafStatistics } from '../../../../core/models/statistics.model';
import { ExamType } from '../../../../core/models/examType.model';
import { District } from '../../../../core/models/district.model';
import { School } from '../../../../core/models/school.model';
import { Teacher } from '../../../../core/models/teacher.model';
import { ResponseHandlerUtil } from '../../../../core/utils/response-handler.util';
import { SelectComponent } from '../../../../shared/components/ui/form-controls/select/select.component';
import { LucideAngularModule, ArrowLeft } from 'lucide-angular';
import { AuthService } from '../../../../core/services/auth.service';
import { NavigationHistoryService } from '../../../../core/services/navigation-history.service';
import { FilterPanelComponent } from '../../../../shared/components/ui/filter-panel/filter-panel.component';
import { FullscreenPanelComponent } from '../../../../shared/components/ui/fullscreen-panel/fullscreen-panel.component';
import { ButtonComponent } from '../../../../shared/components/ui/button/button.component';
import { academicYearLabel, academicYearPeriodLabel, FIRST_TRACKED_ACADEMIC_YEAR, getCurrentAcademicYear } from '../../../../core/utils/academic-year.util';
import { RatingYearService } from '../../../../core/services/rating-year.service';

@Component({
    selector: 'app-statistics-main',
    imports: [CommonModule, FormsModule, SelectComponent, FilterPanelComponent, LucideAngularModule, FullscreenPanelComponent, ButtonComponent],
    templateUrl: './statistics-main.component.html',
    styleUrl: './statistics-main.component.scss'
})
export class StatisticsMainComponent implements OnInit {
    readonly ArrowLeft = ArrowLeft;

    private statisticsService = inject(StatisticsService);
    private districtService = inject(DistrictService);
    private schoolService = inject(SchoolService);
    private teacherService = inject(TeacherService);
    private examTypeService = inject(ExamTypeService);
    private authService = inject(AuthService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private navigationHistory = inject(NavigationHistoryService);
    private ratingYearService = inject(RatingYearService);

    statistics: StatisticsResponse | null = null;
    isLoading = false;
    monthlyTableFullscreen = false;

    // İnkişaf statistikası
    inkishafStatistics: InkishafStatistics | null = null;
    inkishafMinParticipations: number = 2;
    inkishafLoading = false;

    get isAdminUser(): boolean {
        return this.authService.isAdminOrSuperAdmin();
    }

    /**
     * Роли-владельцы (BASE_FIXES_TASK.md §1.3): фильтры district/school/teacher прибиваются
     * к их собственной сущности и блокируются — /statistics открыт им, но только на свою
     * область видимости, не на всю республику. forced*Ids хранятся отдельно от selected*Ids,
     * потому что onFilterReset() должен возвращать именно к ним, а не к пустому фильтру.
     */
    lockDistrictFilter = false;
    lockSchoolFilter = false;
    lockTeacherFilter = false;
    private forcedDistrictIds: string[] = [];
    private forcedSchoolIds: string[] = [];
    private forcedTeacherIds: string[] = [];

    /** У student своей области видимости для /statistics нет (BASE_FIXES_TASK.md §1.2) —
     *  ему сюда попадать не полагается, roleGuard закрывает роут раньше этой проверки. */
    private resolveOwnerScope$(): Observable<void> {
        const role = this.authService.getRole();
        const entityId = this.authService.getCurrentUserValue()?.profile?.entityId;
        if (!entityId) return of(void 0);

        switch (role) {
            case 'districtRepresenter':
                this.lockDistrictFilter = true;
                this.forcedDistrictIds = [String(entityId)];
                return of(void 0);

            // Своего фильтра региона на этой странице нет — регион сводится к списку районов,
            // входящих в него.
            case 'regionRepresenter':
                this.lockDistrictFilter = true;
                return this.districtService.getDistricts({ regionIds: [String(entityId)], page: 1, size: 1000 }).pipe(
                    map((response) => {
                        const data = ResponseHandlerUtil.extractPaginatedData<District>(response);
                        this.forcedDistrictIds = (data.data || []).map((d) => String(d.id));
                    }),
                    catchError(() => of(void 0))
                );

            case 'schoolDirector':
                this.lockDistrictFilter = true;
                this.lockSchoolFilter = true;
                return this.schoolService.getSchoolById(entityId).pipe(
                    map((school: School) => {
                        this.forcedSchoolIds = [String(entityId)];
                        this.forcedDistrictIds = school.district ? [String(school.district.id)] : [];
                    }),
                    catchError(() => of(void 0))
                );

            case 'teacher':
                this.lockDistrictFilter = true;
                this.lockSchoolFilter = true;
                this.lockTeacherFilter = true;
                return this.teacherService.getTeacherById(entityId).pipe(
                    map((teacher: Teacher) => {
                        this.forcedTeacherIds = [String(entityId)];
                        this.forcedSchoolIds = teacher.school ? [String(teacher.school.id)] : [];
                        this.forcedDistrictIds = teacher.district ? [String(teacher.district.id)] : [];
                    }),
                    catchError(() => of(void 0))
                );

            default:
                return of(void 0);
        }
    }

    get inkishafParticipationOptions(): { label: string; value: number }[] {
        const max = this.inkishafStatistics?.maxParticipations ?? 2;
        const upperBound = Math.max(max, this.inkishafMinParticipations);
        return Array.from({ length: upperBound - 1 }, (_, i) => ({
            label: `${i + 2}`,
            value: i + 2
        }));
    }

    // Фильтры
    selectedDistrictIds: string[] = [];
    selectedSchoolIds: string[] = [];
    selectedTeacherIds: string[] = [];
    selectedGrades: number[] = [];
    selectedMonth: number | null = null;
    selectedYear: number = getCurrentAcademicYear();
    // IMTAHAN_NOVLERI_TASK.md §14: null, пока справочник не загружен — устанавливается на
    // базовый тип в loadExamTypes(). Отдельно от прочих фильтров: у него нет "владельца"
    // (BASE_FIXES_TASK.md §1.3 не про типы экзаменов), доступен всем ролям без блокировки.
    selectedExamTypeId: number | null = null;

    // Данные для фильтров
    districts: District[] = [];
    schools: School[] = [];
    // Учитель — только в рамках выбранной школы (backend /teachers/filter фильтрует только по
    // schoolIds, без districtIds), список пуст и select задизейблен, пока школа не выбрана —
    // тот же паттерн каскада, что у districts→schools (PROFILES_V2_TASK.md §4.4).
    teachers: Teacher[] = [];
    allGrades = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    examTypes: ExamType[] = [];

    months = [
        { value: 1, label: 'Yanvar' },
        { value: 2, label: 'Fevral' },
        { value: 3, label: 'Mart' },
        { value: 4, label: 'Aprel' },
        { value: 5, label: 'May' },
        { value: 6, label: 'İyun' },
        { value: 7, label: 'İyul' },
        { value: 8, label: 'Avqust' },
        { value: 9, label: 'Sentyabr' },
        { value: 10, label: 'Oktyabr' },
        { value: 11, label: 'Noyabr' },
        { value: 12, label: 'Dekabr' }
    ];

    // Календарное правило учебного года — из общей утилиты, а не третьей копией той же
    // формулы в файле.
    private readonly currentAcademicYear = getCurrentAcademicYear();
    /** Год, за который реально есть данные (см. RatingYearService). Значение по умолчанию
     *  для селекта года: иначе 1 сентября страница открывается пустой. */
    private ratingYear: number | null = null;
    // KICIK_DUZELISLER_2026-09-11 п.2: годы только с FIRST_TRACKED_ACADEMIC_YEAR (решение
    // заказчика 11.09.2026) — та же логика, что setupAcademicYears() в stats-filters.component.ts,
    // скопирована сюда, а не импортирована (это /statistics, отдельная страница от /stats).
    years = (() => {
        const current = Math.max(getCurrentAcademicYear(), FIRST_TRACKED_ACADEMIC_YEAR);
        const result: number[] = [];
        for (let y = current; y >= FIRST_TRACKED_ACADEMIC_YEAR; y--) {
            result.push(y);
        }
        return result;
    })();
    /** id базового типа (is_base) — на него сбрасывается selectedExamTypeId в onFilterReset(). */
    private baseExamTypeId: number | null = null;

    /** Фильтр по учебному году открыт всем ролям, имеющим доступ к странице (П.8b) — раньше
     *  неадминам отдавался только текущий год. Глубина истории теперь не фиксированное число
     *  лет, а всё от FIRST_TRACKED_ACADEMIC_YEAR до текущего — как в /stats (KICIK_DUZELISLER_2026-09-11 п.2). */
    get availableYears(): number[] {
        return this.years;
    }

    /** Подзаголовок собирается из выбранного года (П.8a) — при смене года в фильтре меняется. */
    get selectedYearSubtitle(): string {
        return `${academicYearPeriodLabel(this.selectedYear)} üzrə ətraflı statistika`;
    }

    /** Возврат туда, откуда пришли (П.9a); /panel — фолбэк на прямой заход/F5. Точная копия
     *  goBack() из region-profile.component.ts. Показывается всегда — на страницу приходят откуда-то. */
    goBack(): void {
        if (this.navigationHistory.canGoBack()) this.navigationHistory.back();
        else this.router.navigate(['/panel']);
    }

    // Options для select компонентов
    // value как строка, не d.id напрямую: selected*Ids типизированы string[] (как и
    // StatisticsFilter/FilterParams), а queryParams всегда приходят строками — при числовых
    // value SelectComponent.isSelected() делает строгое сравнение (===/Array.includes) и не
    // находит совпадения с предзаполненными строками, чек-лист выглядит пустым, хотя фильтр
    // в запрос уходит верно (PROFILES_V2_TASK.md §4.4, поймано при живой проверке).
    get districtOptions() {
        return this.districts.map(d => ({ label: d.name, value: String(d.id) }));
    }

    get schoolOptions() {
        return this.schools.map(s => ({ label: s.name, value: String(s.id) }));
    }

    get teacherOptions() {
        return this.teachers.map(t => ({ label: t.fullname, value: String(t.id) }));
    }

    get gradeOptions() {
        return this.allGrades.map(g => ({ label: g.toString(), value: g }));
    }

    get monthOptions() {
        return this.months.map(m => ({ label: m.label, value: m.value }));
    }

    get examTypeOptions() {
        return this.examTypes.map(t => ({ label: t.nameAz, value: t.id }));
    }

    get yearOptions() {
        // KICIK_DUZELISLER_2026-09-11 п.2: формат "2025/2026", как в рейтингах, вместо "2025-2026".
        return this.availableYears.map(y => ({ label: academicYearLabel(y), value: y }));
    }

    get inkishafTitle(): string {
        if (this.selectedMonth !== null) {
            const monthName = this.months.find(m => m.value === this.selectedMonth)?.label;
            return `${monthName} ayı üzrə inkişaf statistikası`;
        }
        return 'İnkişaf statistikası';
    }

    get statisticsTitle(): string {
        if (this.selectedMonth !== null) {
            const monthName = this.months.find(m => m.value === this.selectedMonth)?.label;
            return `${monthName} ayı üçün statistika`;
        }
        return 'İllik statistika';
    }

    // Получаем статистику для отображения (годовая или за выбранный месяц)
    get displayedStats() {
        if (!this.statistics) return null;

        if (this.selectedMonth !== null) {
            // Учебный год: месяцы 9-12 принадлежат году начала, 1-8 — году+1
            const calendarYear = this.selectedMonth >= 9 ? this.selectedYear : this.selectedYear + 1;
            const expectedKey = `${calendarYear}-${String(this.selectedMonth).padStart(2, '0')}`;
            return this.statistics.monthly.find(m => m.month === expectedKey) || null;
        }

        // Иначе возвращаем годовую статистику
        return this.statistics.yearly;
    }

    get totalCount(): number {
        if (!this.displayedStats) return 0;
        if (this.selectedMonth !== null) {
            return (this.displayedStats as any).totalResults || 0;
        }
        return (this.displayedStats as any).totalStudents || 0;
    }

    ngOnInit(): void {
        // inkishafMinParticipations = 3 для неадминов — отдельное продуктовое правило, к году
        // отношения не имеет (П.8b). Принудительный сброс года для неадминов убран — фильтр открыт всем.
        if (!this.isAdminUser) {
            this.inkishafMinParticipations = 3;
        }

        // Ссылка «Ətraflı statistika» с профилей учителя/школы/района (PROFILES_V2_TASK.md §4.4)
        // приходит сюда с district/school/teacherIds в queryParams — раньше эта страница их
        // вообще не читала, фильтр молча терялся и открывалась статистика по всей республике.
        this.applyQueryParamFilters();
        const yearCameFromUrl = this.route.snapshot.queryParams['year'] != null;
        const examTypeCameFromUrl = this.selectedExamTypeId !== null;

        // Область видимости роли-владельца всегда перекрывает queryParams (BASE_FIXES_TASK.md
        // §1.3) — своя сущность и так ровно то, что «Ətraflı statistika» присылает в ссылке,
        // а прямой заход на /statistics без queryParams иначе показал бы всю республику.
        //
        // Год резолвится ДО загрузки, одной цепочкой: иначе первый запрос уходил бы за текущий
        // год, а ответ резолвера приходил бы уже после него. Явный year из ссылки сильнее.
        const yearAndScope$ = this.ratingYearService.getState().pipe(
            catchError(() => of(null)),
            switchMap(state => {
                this.ratingYear = state?.ratingYear ?? null;
                if (!yearCameFromUrl && this.ratingYear !== null) {
                    this.selectedYear = this.ratingYear;
                }
                return this.resolveOwnerScope$();
            })
        );
        // IMTAHAN_NOVLERI_TASK.md §14: список типов + дефолт на базовый тип резолвится в той же
        // цепочке, ДО первого loadStatistics()/loadInkishafStatistics() — иначе первый запрос
        // ушёл бы без examTypeId (что тоже дало бы базовый тип на бэкенде через resolveExamTypeId,
        // но селект в этот момент показывал бы пустое значение).
        const examTypes$ = this.examTypeService.getExamTypes().pipe(catchError(() => of([])));

        forkJoin([yearAndScope$, examTypes$]).subscribe(([, examTypes]) => {
            this.examTypes = examTypes;
            const base = examTypes.find(t => t.isBase);
            this.baseExamTypeId = base?.id ?? null;
            if (!examTypeCameFromUrl) {
                this.selectedExamTypeId = this.baseExamTypeId ?? (examTypes[0]?.id ?? null);
            }

            if (this.forcedDistrictIds.length > 0) this.selectedDistrictIds = this.forcedDistrictIds;
            if (this.forcedSchoolIds.length > 0) this.selectedSchoolIds = this.forcedSchoolIds;
            if (this.forcedTeacherIds.length > 0) this.selectedTeacherIds = this.forcedTeacherIds;

            this.loadDistricts();
            if (this.selectedDistrictIds.length > 0) {
                this.loadSchools();
            }
            if (this.selectedSchoolIds.length > 0) {
                this.loadTeachers();
            }
            this.loadStatistics();
            this.loadInkishafStatistics();
        });
    }

    private applyQueryParamFilters(): void {
        const params = this.route.snapshot.queryParams;
        if (params['districtIds']) {
            this.selectedDistrictIds = String(params['districtIds']).split(',').filter((id: string) => id.trim() !== '');
        }
        if (params['schoolIds']) {
            this.selectedSchoolIds = String(params['schoolIds']).split(',').filter((id: string) => id.trim() !== '');
        }
        if (params['teacherIds']) {
            this.selectedTeacherIds = String(params['teacherIds']).split(',').filter((id: string) => id.trim() !== '');
        }
        if (params['year']) {
            const year = parseInt(params['year'], 10);
            if (!isNaN(year)) this.selectedYear = year;
        }
        if (params['examTypeId']) {
            const examTypeId = parseInt(params['examTypeId'], 10);
            if (!isNaN(examTypeId)) this.selectedExamTypeId = examTypeId;
        }
        // Written by syncStateToUrl() — back via history or restored by FilterMemoryService.
        if (params['grades']) {
            this.selectedGrades = String(params['grades']).split(',').map(Number).filter((g: number) => !isNaN(g));
        }
        if (params['month']) {
            const month = parseInt(params['month'], 10);
            if (!isNaN(month)) this.selectedMonth = month;
        }
        // Non-admins have a fixed 3 (see ngOnInit) — the URL must not change that.
        if (params['minParticipations'] && this.isAdminUser) {
            const min = parseInt(params['minParticipations'], 10);
            if (!isNaN(min)) this.inkishafMinParticipations = min;
        }
    }

    /** The on-screen filter goes to the URL on every load (replaceUrl): «Geri» via history returns
     *  to the same view, and FilterMemoryService remembers it for the next visit from the menu. */
    private syncStateToUrl(): void {
        if (!this.router.url.startsWith('/statistics')) return;
        this.router.navigate([], {
            relativeTo: this.route,
            queryParams: {
                districtIds: this.selectedDistrictIds.length ? this.selectedDistrictIds.join(',') : undefined,
                schoolIds: this.selectedSchoolIds.length ? this.selectedSchoolIds.join(',') : undefined,
                teacherIds: this.selectedTeacherIds.length ? this.selectedTeacherIds.join(',') : undefined,
                grades: this.selectedGrades.length ? this.selectedGrades.join(',') : undefined,
                month: this.selectedMonth ?? undefined,
                year: this.selectedYear,
                examTypeId: this.selectedExamTypeId ?? undefined,
                minParticipations: this.isAdminUser ? this.inkishafMinParticipations : undefined,
            },
            queryParamsHandling: 'merge',
            replaceUrl: true,
        });
    }

    loadDistricts(): void {
        this.districtService.getDistricts({ page: 1, size: 1000 }).subscribe({
            next: (response) => {
                const data = ResponseHandlerUtil.extractPaginatedData<District>(response);
                this.districts = data.data || [];
            },
            error: (error) => console.error('Error loading districts:', error)
        });
    }

    loadSchools(): void {
        const params: any = { page: 1, size: 10000 };
        if (this.selectedDistrictIds.length > 0) {
            params.districtIds = this.selectedDistrictIds.join(',');
        }

        this.schoolService.getSchools(params).subscribe({
            next: (response) => {
                const data = ResponseHandlerUtil.extractPaginatedData<School>(response);
                this.schools = data.data || [];
            },
            error: (error) => console.error('Error loading schools:', error)
        });
    }

    loadTeachers(): void {
        if (this.selectedSchoolIds.length === 0) {
            this.teachers = [];
            return;
        }

        this.teacherService.getTeachersForFilter({ schoolIds: this.selectedSchoolIds.join(',') })
            .subscribe({
                next: (teachers) => {
                    this.teachers = Array.isArray(teachers) ? teachers : [];
                },
                error: (error) => {
                    this.teachers = [];
                    console.error('Error loading teachers:', error);
                }
            });
    }

    loadStatistics(): void {
        this.isLoading = true;
        this.syncStateToUrl();

        const filters: StatisticsFilter = {
            districtIds: this.selectedDistrictIds.length > 0 ? this.selectedDistrictIds : undefined,
            schoolIds: this.selectedSchoolIds.length > 0 ? this.selectedSchoolIds : undefined,
            teacherIds: this.selectedTeacherIds.length > 0 ? this.selectedTeacherIds : undefined,
            grades: this.selectedGrades.length > 0 ? this.selectedGrades : undefined,
            month: this.selectedMonth !== null ? this.selectedMonth : undefined,
            year: this.selectedYear,
            examTypeId: this.selectedExamTypeId ?? undefined
        };

        this.statisticsService.getStatistics(filters).subscribe({
            next: (response) => {
                this.statistics = ResponseHandlerUtil.extractData<StatisticsResponse>(response);
                this.isLoading = false;
            },
            error: (error) => {
                console.error('Error loading statistics:', error);
                this.isLoading = false;
            }
        });
    }

    loadInkishafStatistics(): void {
        this.inkishafLoading = true;

        this.statisticsService.getInkishafStatistics({
            districtIds: this.selectedDistrictIds.length > 0 ? this.selectedDistrictIds : undefined,
            schoolIds: this.selectedSchoolIds.length > 0 ? this.selectedSchoolIds : undefined,
            teacherIds: this.selectedTeacherIds.length > 0 ? this.selectedTeacherIds : undefined,
            grades: this.selectedGrades.length > 0 ? this.selectedGrades : undefined,
            year: this.selectedYear,
            minParticipations: this.inkishafMinParticipations,
            examTypeId: this.selectedExamTypeId ?? undefined
        }).subscribe({
            next: (response) => {
                this.inkishafStatistics = ResponseHandlerUtil.extractData<InkishafStatistics>(response);
                this.inkishafLoading = false;
            },
            error: (error) => {
                console.error('Error loading inkishaf statistics:', error);
                this.inkishafLoading = false;
            }
        });
    }

    onInkishafParticipationsChange(): void {
        this.loadInkishafStatistics();
        this.syncStateToUrl();
    }

    onDistrictChange(): void {
        this.selectedSchoolIds = [];
        this.selectedTeacherIds = [];
        this.teachers = [];
        this.loadSchools();
        this.loadStatistics();
        this.loadInkishafStatistics();
    }

    onSchoolChange(): void {
        this.selectedTeacherIds = [];
        this.loadTeachers();
        this.loadStatistics();
        this.loadInkishafStatistics();
    }

    onTeacherChange(): void {
        this.loadStatistics();
        // Блок «İnkişaf» тоже сужается по учителю: без teacherIds цифра развивающихся считалась
        // по всей школе, а не по конкретному учителю (П.9b). Бэкенд teacherIds здесь поддерживает
        // (applyStudentFilters в statistics.service.pg.ts).
        this.loadInkishafStatistics();
    }

    onGradeChange(): void {
        this.loadStatistics();
        this.loadInkishafStatistics();
    }

    onMonthChange(): void {
        this.loadStatistics();
    }

    onYearChange(): void {
        this.loadStatistics();
        this.loadInkishafStatistics();
    }

    onExamTypeChange(): void {
        this.loadStatistics();
        this.loadInkishafStatistics();
    }

    onFilterReset(): void {
        // Роль-владелец сбрасывается к своей области видимости, а не к пустому фильтру —
        // иначе задизейбленные district/school/teacher-селекты после сброса показывали бы
        // пустой выбор, а запрос молча ушёл бы по всей республике (BASE_FIXES_TASK.md §1.3).
        this.selectedDistrictIds = [...this.forcedDistrictIds];
        this.selectedSchoolIds = [...this.forcedSchoolIds];
        this.selectedTeacherIds = [...this.forcedTeacherIds];
        this.selectedGrades = [];
        this.selectedMonth = null;
        this.selectedYear = this.ratingYear ?? this.currentAcademicYear;
        this.selectedExamTypeId = this.baseExamTypeId ?? this.selectedExamTypeId;
        this.inkishafMinParticipations = this.isAdminUser ? 2 : 3;
        this.schools = [];
        this.teachers = [];
        if (this.selectedDistrictIds.length > 0) this.loadSchools();
        if (this.selectedSchoolIds.length > 0) this.loadTeachers();
        this.loadStatistics();
        this.loadInkishafStatistics();
    }

    /** Filters that differ from the state onFilterReset() returns to; role-locked ones do not count. */
    get activeFilterCount(): number {
        return [
            this.baseExamTypeId !== null && this.selectedExamTypeId !== this.baseExamTypeId,
            this.selectedYear !== (this.ratingYear ?? this.currentAcademicYear),
            this.selectedMonth !== null,
            !this.lockDistrictFilter && this.selectedDistrictIds.length > 0,
            !this.lockSchoolFilter && this.selectedSchoolIds.length > 0,
            !this.lockTeacherFilter && this.selectedTeacherIds.length > 0,
            this.selectedGrades.length > 0,
        ].filter(Boolean).length;
    }
}
