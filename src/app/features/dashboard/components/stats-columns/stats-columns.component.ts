import { Component, OnInit } from '@angular/core';
import { DashboardService } from '../../services/dashboard.service';
import { UserSettings } from '../../../../core/models/settings.model';
import { EXAM_RESULT_COLUMN_OPTIONS } from '../../../../core/config/column-catalogs';

import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../../shared/components/ui/toast/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { LucideAngularModule, Save, RotateCcw, CheckSquare, Square, GripVertical } from 'lucide-angular';
import { Router } from '@angular/router';
import { CdkDragDrop, CdkDropList, CdkDrag, CdkDragHandle, moveItemInArray } from '@angular/cdk/drag-drop';
import { TabsComponent, TabItem } from '../../../../shared/components/ui/tabs/tabs.component';

interface Column {
    key: string;
    label: string;
    selected: boolean;
    order: number;
}

@Component({
    selector: 'app-stats-columns',
    imports: [
    FormsModule,
    LucideAngularModule,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    TabsComponent
],
    templateUrl: './stats-columns.component.html',
    styleUrl: './stats-columns.component.scss'
})
export class StatsColumnsComponent implements OnInit{
    // Icons
    readonly Save = Save;
    readonly RotateCcw = RotateCcw;
    readonly CheckSquare = CheckSquare;
    readonly Square = Square;
    readonly GripVertical = GripVertical;

    activeTab: number = 0;

    readonly tabs: TabItem[] = [
        { label: 'İnkişaf edən şagirdlər' }, { label: 'Ayın şagirdləri' }, { label: 'İlin şagirdləri' },
        { label: 'İlin müəllimləri' }, { label: 'İlin məktəbləri' }, { label: 'İlin təhsil sektorları' },
        { label: 'İlin regional idarələri' }, { label: 'İmtahan nəticələri' },
    ];

    displayedColumns: string[] = ['id', 'name', 'actions'];
    dataSource: UserSettings = {
        userId: '', // Assuming userId is a string, you can set it to the current user's ID if needed
        developingStudentCollumns: [],
        studentCollumns: [],
        allStudentCollumns: [],
        allTeacherCollumns: [],
        allSchoolCollumns: [],
        allDistrictCollumns: [],
        allRegionCollumns: []
    }; // Assuming Settings is the type for the columns

    developingStudentColumnOptions: Column[] = [
        { key: 'level', label: 'Pillə', selected: false, order: 0 },
        { key: 'code', label: 'İş nömrəsi', selected: false, order: 1 },
        // YENI_DUZELISLER_2026-09-17 п.8: заголовок колонки упрощён, ключ не менялся.
        { key: 'fullname', label: 'Şagird', selected: false, order: 2 },
        { key: 'grade', label: 'Sinifi', selected: false, order: 3 },
        // YENI_DUZELISLER_2026-09-17 п.3: "Müəllimi" как заголовок колонки «учитель ученика» → "Layihə müəllimi".
        { key: 'teacher', label: 'Layihə müəllimi', selected: false, order: 4 },
        { key: 'school', label: 'Məktəbi', selected: false, order: 5 },
        { key: 'district', label: 'Təhsil sektoru', selected: false, order: 6 },
        { key: 'averageScore', label: 'Orta reytinq xalı', selected: false, order: 7 },
        // Customer, 24.12.2026: "Bal faizi" → "Düzgün cavab faizi".
        { key: 'totalScore', label: 'Düzgün cavab faizi', selected: false, order: 8 },
    ];

    monthStudentColumnOptions: Column[] = [
        { key: 'code', label: 'İş nömrəsi', selected: false, order: 0 },
        // YENI_DUZELISLER_2026-09-17 п.8: заголовок колонки упрощён, ключ не менялся.
        { key: 'fullname', label: 'Şagird', selected: false, order: 1 },
        { key: 'grade', label: 'Sinifi', selected: false, order: 2 },
        // YENI_DUZELISLER_2026-09-17 п.3: "Müəllimi" как заголовок колонки «учитель ученика» → "Layihə müəllimi".
        { key: 'teacher', label: 'Layihə müəllimi', selected: false, order: 3 },
        { key: 'school', label: 'Məktəbi', selected: false, order: 4 },
        { key: 'district', label: 'Təhsil sektoru', selected: false, order: 5 },
        { key: 'averageScore', label: 'Orta reytinq xalı', selected: false, order: 6 },
        // Customer, 24.12.2026: "Bal faizi" → "Düzgün cavab faizi".
        { key: 'totalScore', label: 'Düzgün cavab faizi', selected: false, order: 7 },
        // { key: 'place', label: 'Yer', selected: false, order: 10 }
    ];

    studentColumnOptions: Column[] = [
        { key: 'place', label: 'Respublika üzrə yer (ümumi xal)', selected: false, order: 0 },
        { key: 'averagePlace', label: 'Respublika üzrə yer (orta xal)', selected: false, order: 1 },
        { key: 'districtPlace', label: 'Təhsil sektoru üzrə yer (ümumi xal)', selected: false, order: 2 },
        { key: 'averageDistrictPlace', label: 'Təhsil sektoru üzrə yer (orta xal)', selected: false, order: 3 },
        { key: 'schoolPlace', label: 'Məktəb üzrə yer (ümumi xal)', selected: false, order: 4 },
        { key: 'averageSchoolPlace', label: 'Məktəb üzrə yer (orta xal)', selected: false, order: 5 },
        { key: 'filterPlace', label: 'Filtr üzrə yer', selected: false, order: 6 },
        { key: 'code', label: 'İş nömrəsi', selected: false, order: 7 },
        // YENI_DUZELISLER_2026-09-17 п.8: заголовок колонки упрощён, ключ не менялся.
        { key: 'fullname', label: 'Şagird', selected: false, order: 8 },
        { key: 'grade', label: 'Sinifi', selected: false, order: 9 },
        // YENI_DUZELISLER_2026-09-17 п.3: "Müəllimi" как заголовок колонки «учитель ученика» → "Layihə müəllimi".
        { key: 'teacher', label: 'Layihə müəllimi', selected: false, order: 10 },
        { key: 'school', label: 'Məktəbi', selected: false, order: 11 },
        { key: 'district', label: 'Təhsil sektoru', selected: false, order: 12 },
        { key: 'score', label: 'Reytinq xalı', selected: false, order: 13 },
        { key: 'averageScore', label: 'Orta reytinq xalı', selected: false, order: 14 },
        { key: 'participationCount', label: 'İştirak sayı', selected: false, order: 15 },
    ];

    teacherColumnOptions: Column[] = [
        { key: 'place', label: 'Respublika üzrə yer (ümumi xal)', selected: true, order: 0 },
        { key: 'averagePlace', label: 'Respublika üzrə yer (orta xal)', selected: false, order: 1 },
        { key: 'districtPlace', label: 'Təhsil sektoru üzrə yer (ümumi xal)', selected: true, order: 2 },
        { key: 'averageDistrictPlace', label: 'Təhsil sektoru üzrə yer (orta xal)', selected: false, order: 3 },
        { key: 'schoolPlace', label: 'Məktəb üzrə yer (ümumi xal)', selected: false, order: 4 },
        { key: 'averageSchoolPlace', label: 'Məktəb üzrə yer (orta xal)', selected: false, order: 5 },
        { key: 'filterPlace', label: 'Filtr üzrə yer', selected: false, order: 6 },
        { key: 'code', label: 'Kodu', selected: true, order: 7 },
        { key: 'fullName', label: 'Soyadı, adı, ata adı', selected: true, order: 8 },
        { key: 'school', label: 'Məktəbi', selected: true, order: 9 },
        { key: 'district', label: 'Təhsil sektoru', selected: true, order: 10 },
        { key: 'studentCount', label: 'Şagird sayı', selected: true, order: 11 },
        { key: 'score', label: 'Reytinq xalı', selected: true, order: 12 },
        { key: 'averageScore', label: 'Orta reytinq xalı', selected: true, order: 13 },
    ];

    schoolColumnOptions: Column[] = [
        { key: 'place', label: 'Respublika üzrə yer (ümumi xal)', selected: true, order: 0 },
        { key: 'averagePlace', label: 'Respublika üzrə yer (orta xal)', selected: false, order: 1 },
        { key: 'districtPlace', label: 'Təhsil sektoru üzrə yer (ümumi xal)', selected: true, order: 2 },
        { key: 'averageDistrictPlace', label: 'Təhsil sektoru üzrə yer (orta xal)', selected: false, order: 3 },
        { key: 'filterPlace', label: 'Filtr üzrə yer', selected: false, order: 4 },
        { key: 'code', label: 'Kodu', selected: true, order: 5 },
        { key: 'name', label: 'Adı', selected: true, order: 6 },
        { key: 'district', label: 'Təhsil sektoru', selected: true, order: 7 },
        { key: 'studentCount', label: 'Şagird sayı', selected: true, order: 8 },
        { key: 'score', label: 'Reytinq xalı', selected: true, order: 9 },
        { key: 'averageScore', label: 'Orta reytinq xalı', selected: true, order: 10 },
    ];

    districtColumnOptions: Column[] = [
        { key: 'place', label: 'Respublika üzrə yer (ümumi xal)', selected: true, order: 0 },
        { key: 'averagePlace', label: 'Respublika üzrə yer (orta xal)', selected: false, order: 1 },
        { key: 'filterPlace', label: 'Filtr üzrə yer', selected: false, order: 2 },
        { key: 'code', label: 'Kodu', selected: true, order: 3 },
        { key: 'name', label: 'Adı', selected: true, order: 4 },
        { key: 'studentCount', label: 'Şagird sayı', selected: true, order: 5 },
        { key: 'score', label: 'Reytinq xalı', selected: true, order: 6 },
        { key: 'averageScore', label: 'Orta reytinq xalı', selected: true, order: 7 }
    ];

    regionColumnOptions: Column[] = [
        { key: 'place', label: 'Respublika üzrə yer (ümumi xal)', selected: true, order: 0 },
        { key: 'averagePlace', label: 'Respublika üzrə yer (orta xal)', selected: false, order: 1 },
        { key: 'filterPlace', label: 'Filtr üzrə yer', selected: false, order: 2 },
        { key: 'code', label: 'Kodu', selected: true, order: 3 },
        { key: 'name', label: 'Adı', selected: true, order: 4 },
        { key: 'districtCount', label: 'Təhsil sektorlarının sayı', selected: true, order: 5 },
        { key: 'studentCount', label: 'Şagird sayı', selected: true, order: 6 },
        { key: 'score', label: 'Reytinq xalı', selected: true, order: 7 },
        { key: 'averageScore', label: 'Orta reytinq xalı', selected: true, order: 8 }
    ];

    // Admin's own /exam-results columns (Г2, п.3); all selected = what the page shows without a saved setting.
    examResultColumnOptions: Column[] = EXAM_RESULT_COLUMN_OPTIONS.map((c, i) => ({ ...c, selected: true, order: i }));

    userId: string = '';

    constructor(
        private authService: AuthService,
        private dashboardService: DashboardService,
        private toastService: ToastService,
        public router: Router
    ) {}

    ngOnInit(): void {
        // Assuming userId is set from a service or route parameter
        this.userId = this.authService.getUserId() || ''; // Get the current user's ID from the auth service
        if (!this.userId) {
            console.error('User ID is not set. Please ensure the user is authenticated.');
            return;
        }
        // Initialization logic can go here
        this.loadColumns();

    }

    loadColumns(): void {
        this.dashboardService.getRatingColumns(this.userId).subscribe({
            next: (settings: UserSettings | null) => {
                if (settings) this.dataSource = settings;
                // Restore columns order and selected state
                this.restoreColumnOrder(this.developingStudentColumnOptions, settings?.developingStudentCollumns || []);
                this.restoreColumnOrder(this.monthStudentColumnOptions, settings?.studentCollumns || []);
                this.restoreColumnOrder(this.studentColumnOptions, settings?.allStudentCollumns || []);
                this.restoreColumnOrder(this.teacherColumnOptions, settings?.allTeacherCollumns || []);
                this.restoreColumnOrder(this.schoolColumnOptions, settings?.allSchoolCollumns || []);
                this.restoreColumnOrder(this.districtColumnOptions, settings?.allDistrictCollumns || []);
                this.restoreColumnOrder(this.regionColumnOptions, settings?.allRegionCollumns || []);
                // Empty / missing = the page default (all columns), which is what the tab starts with.
                if (settings?.examResultCollumns?.length) {
                    this.restoreColumnOrder(this.examResultColumnOptions, settings.examResultCollumns);
                }
            },
            error: (error) => {
                console.error('Error loading columns:', error);
            }
        });
    }

    private restoreColumnOrder(columns: Column[], savedOrder: string[]): void {
        // Mark columns as selected based on saved settings
        columns.forEach(column => {
            column.selected = savedOrder.includes(column.key);
        });

        // Restore order based on saved array
        if (savedOrder.length > 0) {
            columns.sort((a, b) => {
                const indexA = savedOrder.indexOf(a.key);
                const indexB = savedOrder.indexOf(b.key);

                // If both are in saved order, sort by their position
                if (indexA !== -1 && indexB !== -1) {
                    return indexA - indexB;
                }
                // If only A is saved, it comes first
                if (indexA !== -1) return -1;
                // If only B is saved, it comes first
                if (indexB !== -1) return 1;
                // If neither is saved, keep original order
                return a.order - b.order;
            });

            // Update order property to reflect current positions
            columns.forEach((column, index) => {
                column.order = index;
            });
        }
    }

    saveColumnSettings(): void {
        const selectedDevelopingStudentColumns = this.developingStudentColumnOptions
            .filter(column => column.selected)
            .map(column => column.key);
        const selectedStudentColumns = this.monthStudentColumnOptions
            .filter(column => column.selected)
            .map(column => column.key);
        const selectedAllStudentColumns = this.studentColumnOptions
            .filter(column => column.selected)
            .map(column => column.key);
        const selectedTeacherColumns = this.teacherColumnOptions
            .filter(column => column.selected)
            .map(column => column.key);
        const selectedSchoolColumns = this.schoolColumnOptions
            .filter(column => column.selected)
            .map(column => column.key);
        const selectedDistrictColumns = this.districtColumnOptions
            .filter(column => column.selected)
            .map(column => column.key);
        const selectedRegionColumns = this.regionColumnOptions
            .filter(column => column.selected)
            .map(column => column.key);

        const selectedExamResultColumns = this.examResultColumnOptions
            .filter(column => column.selected)
            .map(column => column.key);

        const userSettings: UserSettings = {
            userId: this.userId || '',
            developingStudentCollumns: selectedDevelopingStudentColumns,
            studentCollumns: selectedStudentColumns,
            allStudentCollumns: selectedAllStudentColumns,
            allTeacherCollumns: selectedTeacherColumns,
            allSchoolCollumns: selectedSchoolColumns,
            allDistrictCollumns: selectedDistrictColumns,
            allRegionCollumns: selectedRegionColumns,
            examResultCollumns: selectedExamResultColumns
        };

        this.dashboardService.saveRatingColumns(userSettings).subscribe({
            next: (response) => {
                this.toastService.show(response.message || 'Sütunlar uğurla yeniləndi', 'success');
            },
            error: (error) => {
                console.error('Error saving settings:', error);
            }
        });
    }

    resetColumns(): void {
        this.developingStudentColumnOptions.forEach(column => column.selected = false);
        this.monthStudentColumnOptions.forEach(column => column.selected = false);
        this.studentColumnOptions.forEach(column => column.selected = false);
        this.teacherColumnOptions.forEach(column => column.selected = false);
        this.schoolColumnOptions.forEach(column => column.selected = false);
        this.districtColumnOptions.forEach(column => column.selected = false);
        this.regionColumnOptions.forEach(column => column.selected = false);
        // The exam-results default is every column in catalog order, not an empty list.
        this.examResultColumnOptions = EXAM_RESULT_COLUMN_OPTIONS.map((c, i) => ({ ...c, selected: true, order: i }));

        // Reset the dataSource to its initial state
        this.dataSource.developingStudentCollumns = [];
        this.dataSource.studentCollumns = [];
        this.dataSource.allStudentCollumns = [];
        this.dataSource.allTeacherCollumns = [];
        this.dataSource.allSchoolCollumns = [];
        this.dataSource.allDistrictCollumns = [];
        this.dataSource.allRegionCollumns = [];
        this.dataSource.examResultCollumns = [];

        // Save the reset settings
        this.saveColumnSettings();
    }

    // Drag & Drop handlers for each tab
    dropDevelopingStudent(event: CdkDragDrop<Column[]>): void {
        moveItemInArray(this.developingStudentColumnOptions, event.previousIndex, event.currentIndex);
        this.updateColumnOrder(this.developingStudentColumnOptions);
    }

    dropMonthStudent(event: CdkDragDrop<Column[]>): void {
        moveItemInArray(this.monthStudentColumnOptions, event.previousIndex, event.currentIndex);
        this.updateColumnOrder(this.monthStudentColumnOptions);
    }

    dropStudent(event: CdkDragDrop<Column[]>): void {
        moveItemInArray(this.studentColumnOptions, event.previousIndex, event.currentIndex);
        this.updateColumnOrder(this.studentColumnOptions);
    }

    dropTeacher(event: CdkDragDrop<Column[]>): void {
        moveItemInArray(this.teacherColumnOptions, event.previousIndex, event.currentIndex);
        this.updateColumnOrder(this.teacherColumnOptions);
    }

    dropSchool(event: CdkDragDrop<Column[]>): void {
        moveItemInArray(this.schoolColumnOptions, event.previousIndex, event.currentIndex);
        this.updateColumnOrder(this.schoolColumnOptions);
    }

    dropDistrict(event: CdkDragDrop<Column[]>): void {
        moveItemInArray(this.districtColumnOptions, event.previousIndex, event.currentIndex);
        this.updateColumnOrder(this.districtColumnOptions);
    }

    dropRegion(event: CdkDragDrop<Column[]>): void {
        moveItemInArray(this.regionColumnOptions, event.previousIndex, event.currentIndex);
        this.updateColumnOrder(this.regionColumnOptions);
    }

    dropExamResult(event: CdkDragDrop<Column[]>): void {
        moveItemInArray(this.examResultColumnOptions, event.previousIndex, event.currentIndex);
        this.updateColumnOrder(this.examResultColumnOptions);
    }

    private updateColumnOrder(columns: Column[]): void {
        columns.forEach((column, index) => {
            column.order = index;
        });
    }
}
