import { takeUntil } from 'rxjs/operators'
import { Component, Input, OnInit, OnDestroy } from '@angular/core'
import { forkJoin, interval, Subject, Subscription } from 'rxjs'
import { DiplomUserService } from '../../services/diplom-user.service'
import { DiplomUser } from '../../models/diplom-user.model'
import { isLecturerMode } from '../../models/diplom-role'
import {
  MatDialog,
  MatOptionSelectionChange,
  MatSnackBar,
} from '@angular/material'
import { AddProjectDialogComponent } from './add-project-dialog/add-project-dialog.component'
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component'
import { AssignProjectDialogComponent } from './assign-project-dialog/assign-project-dialog.component'
import { ProjectsService } from '../../services/projects.service'
import { Project } from '../../models/project.model'
import { AppComponent } from '../../app.component'
import { CoreGroup } from 'src/app/models/core-group.model'
import { GroupService } from '../../services/group.service'
import { TranslatePipe } from 'educats-translate'
import { ToastrService } from 'ngx-toastr'
import { LanguageService } from 'src/app/services/language.service'

@Component({
  selector: 'app-projects',
  templateUrl: './projects.component.html',
  styleUrls: ['./projects.component.less'],
})
export class ProjectsComponent implements OnInit, OnDestroy {
  @Input() diplomUser: DiplomUser

  private readonly POLLING_INTERVAL = 5000
  private dialogOpen = false
  private pauseUntil = 0
  private pollingSubscription: Subscription
  private readonly destroy$ = new Subject<void>()
  private destroyed = false


  private COUNT = 1000000
  private PAGE = 1
  public selectedGroup: string = null
  private groups: CoreGroup[]
  private projects: Project[]
  private projectsSubscription: Subscription
  private projectGroups: String[]
  private filteredProjects: Project[] = []
  public isLecturer = false
  public themes = [
    {
      name: this.translatePipe.transform(
        'text.diplomProject.head',
        'Руководитель проекта'
      ),
      value: true,
    },
    {
      name: this.translatePipe.transform(
        'text.diplomProject.secretary',
        'Секретарь ГЭК'
      ),
      value: false,
    },
  ]
  public theme = undefined

  public toggleNameForTranslate: string = 'text.diplomProject.head'
  public toggleNameTranslate: string = 'Руководитель проекта'

  private searchString = ''
  private sorting = 'Id'
  private direction = 'desc'

  constructor(
    private appComponent: AppComponent,
    private groupService: GroupService,
    private projectsService: ProjectsService,
    private dialog: MatDialog,
    private toastr: ToastrService,
    public translatePipe: TranslatePipe,
    private languageService: LanguageService,
    private diplomUserService: DiplomUserService
  ) {}

  private startPolling() {
    if (this.pollingSubscription) return
    this.pollingSubscription = interval(this.POLLING_INTERVAL)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.dialogOpen || this.dialog.openDialogs.length > 0 || Date.now() < this.pauseUntil) return
        this.retrieveProjects(true)
      })
  }

  ngOnDestroy() {
    this.destroyed = true
    this.destroy$.next()
    this.destroy$.complete()
  }

  ngOnInit() {
    this.startPolling()
    this.isLecturer = isLecturerMode(this.diplomUser)
    this.groupService
      .getGroupsByUser(this.diplomUser.UserId)
      .pipe(takeUntil(this.destroy$)).subscribe((res) => {
        this.groups = res.Groups
      })
    this.theme = this.isLecturer ? this.themes[0] : this.themes[1]
    this.retrieveProjects()
  }

  lecturerStatusChange(event: any) {
    const value = event.value.value

    this.isLecturer = value
    this.theme = this.isLecturer ? this.themes[0] : this.themes[1]

    localStorage.setItem('toggle', value)

    this.selectedGroup = null

    this.filteredProjects = []

    this.retrieveProjects()
  }

  retrieveProjects(silent = false) {
    const lecturerMode = this.isLecturer
    const url =
      'count=' +
      this.COUNT +
      '&page=' +
      this.PAGE +
      '&filter={"isSecretary":"' +
      !this.isLecturer +
      '","searchString":"' +
      this.searchString +
      '"}' +
      '&sorting[' +
      this.sorting +
      ']=' +
      this.direction

    this.projectsSubscription = forkJoin([
      this.projectsService.getProjects(url),
      this.diplomUserService.getUser(),
    ])
      .pipe(takeUntil(this.destroy$)).subscribe((res) => {
        if (this.destroyed || lecturerMode !== this.isLecturer || (silent && (this.dialogOpen || this.dialog.openDialogs.length > 0))) return
        this.diplomUser.HasAssignedDiplomProject = res[1].HasAssignedDiplomProject
        this.diplomUser.HasChosenDiplomProject = res[1].HasChosenDiplomProject
        this.projects = res[0].Items
        this.projectGroups = this.projects
          .map((a) => a.Group)
          .filter((v, i, a) => a.indexOf(v) === i)
        if (!this.isLecturer && this.diplomUser.IsSecretary &&
            (!this.selectedGroup || !this.projectGroups.includes(this.selectedGroup))) {
          this.selectedGroup = this.projectGroups[0] as string
        }
        this.filteredProjects = this.selectedGroup
          ? this.projects.filter((project) => project.Group === this.selectedGroup)
          : this.projects
      })
  }

  onSearchChange(searchText: string) {
    this.searchString = searchText
    if (this.projectsSubscription) {
      this.projectsSubscription.unsubscribe()
    }
    this.retrieveProjects()
  }

  _selectedGroup(event: MatOptionSelectionChange) {
    if (!event.isUserInput) return

    this.selectedGroup = event.source.value

    this.filteredProjects = this.projects.filter(
      (x) => x.Group == this.selectedGroup
    )
  }

  sort(field: string, direction: string) {
    if (!direction) {
      this.sorting = 'Id'
      this.direction = 'desc'
    } else {
      this.sorting = field
      this.direction = direction
    }
    if (this.projectsSubscription) {
      this.projectsSubscription.unsubscribe()
    }
    this.retrieveProjects()
  }

  chooseDiplomProject(project: Project) {
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      autoFocus: false,
      width: '600px',
      data: {
        label: this.translatePipe.transform(
          'text.diplomProject.chooseTheme',
          'Выбор темы дипломного проекта'
        ),
        message: this.translatePipe.transform(
          'text.diplomProject.check',
          'Вы действительно хотите выбрать данную тему дипломного проекта?'
        ),
        projectTheme: project.Theme,
        alert: this.translatePipe.transform(
          'text.diplomProject.selection.alert',
          'После выбора темы ожидайте подтверждения руководителя дипломного проекта. ' +
            'Затем появится возможность скачать лист задания. Если выбранная тема будет отклонена ' +
            'руководителем дипломного проекта, она вновь станет доступной всем студентам.'
        ),
        actionName: this.translatePipe.transform(
          'text.diplomProject.choose',
          'Выбрать'
        ),
        color: 'primary',
      },
    })

    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false
      this.pauseUntil = Date.now() + this.POLLING_INTERVAL
      if (result != null && result) {
        this.projectsService.chooseProject(project.Id).pipe(takeUntil(this.destroy$)).subscribe(() => {
          this.appComponent.ngOnInit()
          this.addFlashMessageSuccess(
            this.translatePipe.transform(
              'text.editor.edit.response',
              'Тема успешно выбрана'
            )
          )
        })
      }
    })
  }

  addProject() {
    const dialogRef = this.dialog.open(AddProjectDialogComponent, {
      autoFocus: false,
      width: '600px',
      height: '100%',
      position: { top: '0%' },
      data: {
        groups: this.groups.sort((a, b) =>
          a.GroupName.localeCompare(b.GroupName)
        ),
        selectedGroups: this.groups.slice(),
      },
    })

    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false
      this.pauseUntil = Date.now() + this.POLLING_INTERVAL
      if (result != null && result.name != null) {
        var checkTheme = this.projects.find((i) => i.Theme === result.name)
        if (checkTheme == undefined) {
          this.projectsService
            .editProject(
              null,
              result.name,
              result.selectedGroups.map((group) => group.GroupId)
            )
            .pipe(takeUntil(this.destroy$)).subscribe(
              () => {
                this.retrieveProjects()
                this.addFlashMessageSuccess(
                  this.translatePipe.transform(
                    'text.editor.edit.responseSave',
                    'Тема успешно сохранена'
                  )
                )
              },
              () =>
                this.addFlashMessageError(
                  this.translatePipe.transform(
                    'text.editor.edit.responseError',
                    'Такая тема уже существует'
                  )
                )
            )
        } else {
          this.addFlashMessageError(
            this.translatePipe.transform(
              'text.editor.edit.responseError',
              'Такая тема уже существует'
            )
          )
        }
      }
    })
  }

  editProject(project: Project) {
    this.projectsService.getProject(project.Id).pipe(takeUntil(this.destroy$)).subscribe((response) => {
      const dialogRef = this.dialog.open(AddProjectDialogComponent, {
        autoFocus: false,
        width: '600px',
        height: '100%',
        position: { top: '0%' },
        data: {
          name: project.Theme,
          groups: this.groups,
          selectedGroups: this.groups.filter((g) =>
            response.SelectedGroupsIds.find((id) => g.GroupId === id)
          ),
          edit: true,
        },
      })

      dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false
      this.pauseUntil = Date.now() + this.POLLING_INTERVAL
        if (result != null) {
          this.projectsService
            .editProject(
              project.Id,
              result.name,
              result.selectedGroups.map((group) => group.GroupId)
            )
            .pipe(takeUntil(this.destroy$)).subscribe(() => {
              this.retrieveProjects()
              this.addFlashMessageSuccess(
                this.translatePipe.transform(
                  'text.editor.edit.responseSave',
                  'Тема успешно сохранена'
                )
              )
            })
        }
      })
    })
  }

  deleteProject(project: Project) {
    if (project.Student === null) {
      const dialogRef = this.dialog.open(ConfirmDialogComponent, {
        autoFocus: false,
        width: '600px',
        data: {
          label: this.translatePipe.transform(
            'text.diplomProject.removeTheme',
            'Удаление темы дипломного проекта'
          ),
          message: this.translatePipe.transform(
            'text.diplomProject.removeThemeQuestion',
            'Вы действительно хотите удалить тему дипломного проекта?'
          ),
          actionName: this.translatePipe.transform(
            'text.diplomProject.removeButton',
            'Удалить'
          ),
          color: 'primary',
        },
      })

      dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false
      this.pauseUntil = Date.now() + this.POLLING_INTERVAL
        if (result != null && result) {
          this.projectsService.deleteProject(project.Id).pipe(takeUntil(this.destroy$)).subscribe(() => {
            this.retrieveProjects()
            this.addFlashMessageSuccess(
              this.translatePipe.transform(
                'text.editor.edit.responseDelete',
                'Тема успешно удалена'
              )
            )
          })
        }
      })
    } else {
      this.addFlashMessageError(
        this.translatePipe.transform(
          'text.editor.edit.cancelTheme',
          'Отмените назначение темы'
        )
      )
    }
  }

  assignProject(project: Project) {
    this.projectsService
      .getStudents(
        'count=' +
          this.COUNT +
          '&page=' +
          this.PAGE +
          '&filter[diplomProjectId]=' +
          project.Id
      )
      .pipe(takeUntil(this.destroy$)).subscribe((response) => {
        const dialogRef = this.dialog.open(AssignProjectDialogComponent, {
          autoFocus: false,
          width: '600px',
          height: '100%',
          position: { top: '0%' },
          data: {
            students: response.Items,
          },
        })

        dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false
      this.pauseUntil = Date.now() + this.POLLING_INTERVAL
          if (result != null && result) {
            this.projectsService
              .assignProject(project.Id, result)
              .pipe(takeUntil(this.destroy$)).subscribe(() => {
                this.retrieveProjects()
                this.addFlashMessageSuccess(
                  this.translatePipe.transform(
                    'text.editor.edit.assignThemeForStudent',
                    'Тема успешно назначена студенту'
                  )
                )
              })
          }
        })
      })
  }

  approveChoice(project: Project) {
    this.projectsService.approveChoice(project.Id).pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.retrieveProjects()
      this.addFlashMessageSuccess(
        this.translatePipe.transform(
          'text.editor.edit.responseAssign',
          'Тема успешно подтверждена'
        )
      )
    })
  }

  removeAssignment(project: Project) {
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      autoFocus: false,
      width: '600px',
      data: {
        label: this.translatePipe.transform(
          'text.diplomProject.cancelAssignTheme',
          'Отменить назначение темы дипломного проекта'
        ),
        message: this.translatePipe.transform(
          'text.diplomProject.cancelAssignQuestion',
          'Вы действительно хотите отменить назначение темы дипломного проекта?'
        ),
        actionName: this.translatePipe.transform(
          'text.diplomProject.removeAssign',
          'Убрать назначение'
        ),
        color: 'primary',
      },
    })

    dialogRef.afterClosed().pipe(takeUntil(this.destroy$)).subscribe((result) => {
      this.dialogOpen = false
      this.pauseUntil = Date.now() + this.POLLING_INTERVAL
      if (result != null && result) {
        this.projectsService.removeAssignment(project.Id).pipe(takeUntil(this.destroy$)).subscribe(() => {
          this.retrieveProjects()
          this.addFlashMessageSuccess(
            this.translatePipe.transform(
              'text.editor.edit.responseRemove',
              'Назначение успешно отменено'
            )
          )
        })
      }
    })
  }

  downloadTaskSheet(project: Project) {
    const lang = this.languageService.current

    location.href =
      location.origin +
      '/api/DpTaskSheetDownload?diplomProjectId=' +
      project.Id +
      '&lang=' +
      lang
  }

  addFlashMessageSuccess(msg: string) {
    this.toastr.success(msg)
  }

  addFlashMessageError(msg: string) {
    this.toastr.error(msg)
  }
}
