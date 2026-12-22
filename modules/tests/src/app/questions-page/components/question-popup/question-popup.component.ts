import { Component, Inject, OnInit } from '@angular/core'
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
  MatSlideToggleChange,
} from '@angular/material'
import { TestService } from '../../../service/test.service'
import { Question } from '../../../models/question/question.model'
import { FormControl, FormGroup, Validators } from '@angular/forms'
import { Answer } from '../../../models/question/answer.model'
import { AutoUnsubscribe } from '../../../decorator/auto-unsubscribe'
import { AutoUnsubscribeBase } from '../../../core/auto-unsubscribe-base'
import { of, Subject } from 'rxjs'
import { catchError, takeUntil, tap } from 'rxjs/operators'
import { Base64UploaderPlugin } from '../../../core/Base64Upload'
import { FormUtils } from '../../../utils/form.utils'
import { NavItem } from '../../../models/nav-item'
import { TranslatePipe } from 'educats-translate'
import { whitespace } from 'src/app/shared/validators/whitespace.validator'
import { CatsService } from 'src/app/service/cats.service'
import 'ckeditor5-custom-build/build/translations/ru'
import 'ckeditor5-custom-build/build/translations/en-gb'

import * as Editor from 'ckeditor5-custom-build/build/ckeditor'

@AutoUnsubscribe
@Component({
  selector: 'app-question-popup',
  templateUrl: './question-popup.component.html',
  styleUrls: ['./question-popup.component.less'],
})
export class QuestionPopupComponent
  extends AutoUnsubscribeBase
  implements OnInit
{
  public question: Question = new Question()
  public chosenQuestionType: any = 0
  public chosenType: any
  public titleQuestionIndex = 'Вопрос '
  public questionIndex = 0
  isCreatingNewQuestion: boolean = false
  navItems: NavItem[] = []

  public editor = Editor
  public model = {
    editorData: '',
    config: {
      placeholder: '',
      removePlugins: '',
      toolbar: {
        items: [
          'undo',
          'redo',
          '|',
          'heading',
          '|',
          'fontfamily',
          'fontsize',
          'fontColor',
          'fontBackgroundColor',
          '|',
          'bold',
          'italic',
          'strikethrough',
          'subscript',
          'superscript',
          'code',
          '|',
          'link',
          'uploadImage',
          '|',
          'MathType',
          '|',
          'blockQuote',
          'codeBlock',
          '|',
          'alignment',
          '|',
          'bulletedList',
          'numberedList',
          'todoList',
          'outdent',
          'indent',
        ],
        shouldNotGroupWhenFull: true,
      },
    },
  }

  public chars: { [key: string]: string } = {}
  public charsNeskolko: { [key: string]: any[] } = {}
  public charsWords: { [key: string]: string } = {}
  public charsSequence: { [key: string]: string } = {}
  public charsde: any
  public newCase: boolean
  public readonly ANSWER_TYPES: any = [
    { id: 0, label: 'text.test.one.variant' },
    { id: 1, label: 'text.test.many.variant' },
    { id: 2, label: 'text.test.from.keyboard' },
    { id: 3, label: 'text.test.sequence' },
  ]
  public formGroup: FormGroup
  public concept: any
  public selectedConcept: string
  private unsubscribeStream$: Subject<void> = new Subject<void>()
  public conceptId: any
  public showDescription: boolean
  public eumkNavItems: NavItem[] = []
  public isLoading = false
  public sectionsLoading = false
  public hasChanges = false

  constructor(
    public dialogRef: MatDialogRef<QuestionPopupComponent>,
    @Inject(MAT_DIALOG_DATA) public data: any,
    private testService: TestService,
    private translatePipe: TranslatePipe,
    private catsService: CatsService
  ) {
    super()
    if (this.data.event) {
      this.questionIndex = Number(this.data.event.index)
    }
    this.model.config.placeholder = this.translatePipe.transform(
      'question.edit.placeholder',
      'Введите содержимое...'
    )
  }

  ngOnInit() {
    const subject = JSON.parse(localStorage.getItem('currentSubject'))
    this.isCreatingNewQuestion = !this.data.event

    this.initForm()
    if (this.data.event) {
      this.isLoading = true
      this.testService
        .getQuestion(this.data.event.event)
        .pipe(takeUntil(this.unsubscribeStream$))
        .subscribe((question) => {
          this.applyQuestionData(question)
          this.isLoading = false
          this.loadEumkSections(subject.id)
        })
    } else {
      this.newCase = true
      this.setupNewQuestionForm()
      this.loadEumkSections(subject.id)
    }
  }

  private applyQuestionData(question: Question): void {
    this.question = question
    this.newCase = false
    if (this.data.isEUMKTest) {
      this.conceptId = question.ConceptId
    }
    this.formGroup = new FormGroup({
      Title: new FormControl(
        this.question.Title,
        Validators.compose([
          Validators.maxLength(255),
          Validators.required,
          whitespace,
        ])
      ),
      Description: new FormControl(this.question.Description),
      ComplexityLevel: new FormControl(
        this.question.ComplexityLevel,
        Validators.compose([
          Validators.max(10),
          Validators.min(1),
          Validators.required,
        ])
      ),
    })
    this.chosenQuestionType = question.QuestionType
    this.initExisting(this.question.Answers)
    this.trackFormChanges()
  }

  private setupNewQuestionForm(): void {
    this.question.ComlexityLevel = 1
    this.question.ComplexityLevel = 1
    this.formGroup = new FormGroup({
      Title: new FormControl(
        '',
        Validators.compose([
          Validators.maxLength(255),
          Validators.required,
          whitespace,
        ])
      ),
      Description: new FormControl(
        ''
        /*Validators.compose([Validators.maxLength(1000)])*/
      ),
      ComplexityLevel: new FormControl(
        1,
        Validators.compose([
          Validators.max(10),
          Validators.min(1),
          Validators.required,
        ])
      ),
    })
    this.trackFormChanges()
  }

  private loadEumkSections(subjectId: string): void {
    if (!this.data.isEUMKTest) {
      return
    }

    this.sectionsLoading = true
    const rootId = this.data.eumkRootConceptId
    const sections$ = rootId
      ? this.testService.getEumkConceptTree(rootId)
      : this.testService.getConcepts(subjectId)

    sections$
      .pipe(
        catchError(() => of([])),
        takeUntil(this.unsubscribeStream$)
      )
      .subscribe((concept) => {
        this.navItems = this.filterTopicsWithContent(concept || [])
        this.applyEumkNavItems()
        if (this.conceptId) {
          this.getConceptName()
        }
        this.sectionsLoading = false
      })
  }

  onNoClick(): void {
    this.dialogRef.close()
  }

  public markChanged(): void {
    this.hasChanges = true
  }

  private trackFormChanges(): void {
    this.formGroup.valueChanges
      .pipe(takeUntil(this.unsubscribeStream$))
      .subscribe(() => this.markChanged())
  }

  public addAnswer(): void {
    this.markChanged()
    if (this.chosenQuestionType === 0) {
      let num: any = Object.keys(this.chars)[Object.keys(this.chars).length - 1]
      num = Number(num.split('key')[1])
      this.chars['key' + (num + 1)] = ''
      this.charsde = Object.keys(this.chars)
    } else if (this.chosenQuestionType === 1) {
      let num: any = Object.keys(this.charsNeskolko)[
        Object.keys(this.charsNeskolko).length - 1
      ]
      num = Number(num.split('key')[1])
      this.charsNeskolko['key' + (num + 1)] = []
      this.charsNeskolko['key' + (num + 1)][0] = ''
      this.charsNeskolko['key' + (num + 1)][1] = false
      this.charsde = Object.keys(this.charsNeskolko)
    } else if (this.chosenQuestionType === 2) {
      let num: any = Object.keys(this.charsWords)[
        Object.keys(this.charsWords).length - 1
      ]
      num = Number(num.split('key')[1])
      this.charsWords['key' + (num + 1)] = ''
      this.charsde = Object.keys(this.charsWords)
    } else if (this.chosenQuestionType === 3) {
      let num: any = Object.keys(this.charsSequence)[
        Object.keys(this.charsSequence).length - 1
      ]
      num = Number(num.split('key')[1])
      this.charsSequence['key' + (num + 1)] = ''
      this.charsde = Object.keys(this.charsSequence)
    }
  }

  public onValueChange(event): void {
    this.markChanged()
    this.chosenQuestionType = event.source.value
    this.charsde = []
    this.question['QuestionType'] = event.source.value
    if (this.chosenQuestionType === 0) {
      this.initForm()
    } else if (this.chosenQuestionType === 1) {
      this.initNeskolko()
    } else if (this.chosenQuestionType === 2) {
      this.initWords()
    } else if (this.chosenQuestionType === 3) {
      this.initSequence()
    }
  }

  public deleteAnswer(control: string) {
    this.markChanged()
    if (this.chosenQuestionType === 0) {
      delete this.chars[control]
      this.charsde = Object.keys(this.chars)
    } else if (this.chosenQuestionType === 1) {
      delete this.charsNeskolko[control]
      this.charsde = Object.keys(this.charsNeskolko)
    } else if (this.chosenQuestionType === 2) {
      delete this.charsWords[control]
      this.charsde = Object.keys(this.charsWords)
    } else if (this.chosenQuestionType === 3) {
      delete this.charsSequence[control]
      this.charsde = Object.keys(this.charsSequence)
    }
  }

  public onYesClick() {
    if (this.formGroup.invalid) {
      FormUtils.highlightInvalidControls(this.formGroup)
      return
    }
    const value = this.formGroup.value
    this.question.Title = value.Title
    this.question.Description = value.Description
    this.question.ComplexityLevel = value.ComplexityLevel
    this.question.Answers = []
    if (this.chosenQuestionType === 0) {
      if (this.chosenType) {
        Object.values(this.chars).forEach((value) => {
          const question = new Answer()
          question['Content'] = value
          question['IsCorrect'] = 0
          this.question.Answers.push(question)
        })
        const num = Number(this.chosenType.split('key')[1])
        this.question.Answers[num].IsCorrect = 1
        this.question.Answers[0].QuestionId = 0
      } else {
        this.catsService.showMessage({
          Message: this.translatePipe.transform(
            'text.test.check.correctness',
            'Проверьте варианты ответов. Они не должны быть пустыми'
          ),
          Code: '500',
        })
        return
      }
    } else if (this.chosenQuestionType === 1) {
      Object.values(this.charsNeskolko).forEach((value) => {
        const question = new Answer()
        question['Content'] = value[0]
        question['IsCorrect'] = value[1] ? 1 : 0
        this.question.Answers.push(question)
      })
      this.question.Answers[0].QuestionId = 0

      this.charsde = Object.keys(this.charsNeskolko)
    } else if (this.chosenQuestionType === 2) {
      Object.values(this.charsWords).forEach((value) => {
        const question = new Answer()
        question['Content'] = value
        question['IsCorrect'] = 0
        this.question.Answers.push(question)
      })
      this.question.Answers[0].QuestionId = 0
    } else if (this.chosenQuestionType === 3) {
      Object.values(this.charsSequence).forEach((value) => {
        const question = new Answer()
        question['Content'] = value
        question['IsCorrect'] = 0
        this.question.Answers.push(question)
      })
      this.question.Answers[0].QuestionId = 0
    }

    this.question['TestId'] = this.data.test
    /*this.question['QuestionType'] = 0;
    this.question['Id'] = 0;
    this.question['ConceptId'] = null;*/
    if (this.data.isEUMKTest) {
      this.question.ConceptId = this.conceptId
    }
    this.testService
      .saveQuestion(this.question)
      .pipe(takeUntil(this.unsubscribeStream$))
      .subscribe(
        (res) => {
          if (res.ErrorMessage) {
            this.catsService.showMessage({
              Message: res.ErrorMessage,
              Code: '500',
            })
          } else {
            this.catsService.showMessage({
              Message: this.newCase
                ? this.translatePipe.transform(
                    'text.test.question.created',
                    'Вопрос создан'
                  )
                : this.translatePipe.transform(
                    'text.test.question.changed',
                    'Вопрос изменен'
                  ),
              Code: '200',
            })
            this.dialogRef.close(true)
          }
        },
        () => {
          this.catsService.showMessage({
            Message: this.translatePipe.transform(
              'text.test.internal.server.error',
              'Ошибка ответа сервера'
            ),
            Code: '500',
          })
        }
      )
  }

  getPopupTypeTooltip() {
    const answerType = this.ANSWER_TYPES.filter(
      (x) => x.id === (this.question.QuestionType || 0)
    )[0]
    return answerType
      ? this.translatePipe.transform(answerType.label, answerType.label)
      : ''
  }

  selectConcept(Id: any) {
    this.markChanged()
    this.conceptId = Id
    this.question.ConceptId = Id
    this.getConceptName()
  }

  private filterTopicsWithContent(items: NavItem[]): NavItem[] {
    return (items || []).reduce((result: NavItem[], item: NavItem) => {
      const children = this.filterTopicsWithContent(item.Children)
      const hasOwnContent = !!item.HasData || !!item.TestId

      if (hasOwnContent || children.length > 0) {
        result.push({
          ...item,
          Children: children,
        })
      }

      return result
    }, [])
  }

  private applyEumkNavItems(): void {
    const rootId = this.data?.eumkRootConceptId
    if (!this.navItems?.length || !rootId) {
      this.eumkNavItems = this.navItems || []
      return
    }
    this.eumkNavItems = this.navItems.filter((item) => item.Id === rootId)
  }

  public isTopicDisabled(item: NavItem): boolean {
    if (!this.conceptId) {
      return false
    }
    if (!this.containsConcept(this.eumkNavItems, this.conceptId)) {
      return false
    }
    return this.conceptId !== item.Id && !this.hasChild(item, this.conceptId)
  }

  private containsConcept(items: NavItem[], conceptId: any): boolean {
    return (items || []).some(
      (item) =>
        item.Id === conceptId || this.containsConcept(item.Children, conceptId)
    )
  }

  hasChild(item: any, conceptId: number): boolean {
    if (!item.Children) return false

    return item.Children.some((child) => {
      return child.Id === conceptId || this.hasChild(child, conceptId)
    })
  }

  public getChildById(concepts: any, id): any {
    for (const concept of concepts) {
      if (concept.Id === id) {
        return concept
      }

      if (concept.Children && concept.Children.length > 0) {
        const resultOrderItem = this.getChildById(concept.Children, id)

        if (resultOrderItem) {
          return resultOrderItem
        }
      }
    }
    return null
  }

  private initForm() {
    this.chars = {}
    this.chars['key0'] = ''
    this.charsde = Object.keys(this.chars)
  }

  private initNeskolko() {
    this.charsNeskolko = {}
    this.charsNeskolko['key0'] = []
    this.charsNeskolko['key0'][0] = ''
    this.charsNeskolko['key0'][1] = false
    this.charsde = Object.keys(this.charsNeskolko)
  }

  private initWords() {
    this.charsWords = {}
    this.charsWords['key0'] = ''
    this.charsde = Object.keys(this.charsWords)
  }

  private initSequence() {
    this.charsSequence = {}
    this.charsSequence['key0'] = ''
    this.charsde = Object.keys(this.charsSequence)
  }

  private initExisting(answers: Answer[]) {
    if (this.chosenQuestionType === 0) {
      answers.forEach((answer, index) => {
        this.chars['key' + index] = answer.Content
        if (answer.IsCorrect === 1) {
          this.chosenType = 'key' + index
        }
      })
      this.charsde = Object.keys(this.chars)
    } else if (this.chosenQuestionType === 1) {
      answers.forEach((answer, index) => {
        this.charsNeskolko['key' + index] = []
        this.charsNeskolko['key' + index][0] = answer.Content
        this.charsNeskolko['key' + index][1] = answer.IsCorrect
      })
      this.charsde = Object.keys(this.charsNeskolko)
    } else if (this.chosenQuestionType === 2) {
      answers.forEach((answer, index) => {
        this.charsWords['key' + index] = answer.Content
      })
      this.charsde = Object.keys(this.charsWords)
    } else if (this.chosenQuestionType === 3) {
      answers.forEach((answer, index) => {
        this.charsSequence['key' + index] = answer.Content
      })
      this.charsde = Object.keys(this.charsSequence)
    }
  }

  private getConceptName() {
    const questionConcept = this.getChildById(
      this.eumkNavItems.length ? this.eumkNavItems : this.navItems,
      this.question.ConceptId
    )
    this.selectedConcept = questionConcept?.Name
  }

  public descriptionStateChange(event: MatSlideToggleChange): void {
    this.showDescription = event.checked
  }
}
