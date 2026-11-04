(in-package :cl-user)
;; Product content belongs to the Lisp application, not duplicated in the client.
(defparameter *examples*
  (list
   (obj "id" "hello" "title" "Hello, Lisp" "category" "Start here" "description" "Your first expression. The function goes first; the values follow."
        "code" (format nil "; A little code. A lot of possibility.~%(format nil \"Hello, ~a!\" \"Lisp\")" "~a"))
   (obj "id" "squares" "title" "Think in lists" "category" "Lists" "description" "Transform an entire list with a tiny anonymous function."
        "code" (format nil "; Give each number a new perspective.~%(mapcar (lambda (x) (* x x))~%        '(1 2 3 4 5 6))"))
   (obj "id" "pipeline" "title" "A functional pipeline" "category" "Functions" "description" "Keep the even numbers, square them, then add the results."
        "code" (format nil "(reduce #'+~%  (mapcar (lambda (x) (* x x))~%    (filter #'evenp (range 1 11))))"))
   (obj "id" "local" "title" "Names for your ideas" "category" "Bindings" "description" "LET gives values a local name. Your code stays self-contained."
        "code" (format nil "(let ((radius 5)~%      (pi 3.14159))~%  (* pi radius radius))"))
   (obj "id" "closure" "title" "Functions that remember" "category" "Functions" "description" "A lambda captures its surrounding lexical bindings."
        "code" (format nil "(let* ((factor 3)~%       (scale (lambda (x) (* factor x))))~%  (mapcar scale '(10 20 30)))"))
   (obj "id" "sequence" "title" "Build a sequence" "category" "Lists" "description" "Collect a small table of powers using the supported LOOP grammar."
        "code" (format nil "(loop for n from 1 below 9~%      collect (list n (expt 2 n)))"))
   (obj "id" "sort" "title" "Put things in order" "category" "Lists" "description" "Pass a function as a sorting rule. The input stays intact."
        "code" "(sort '(42 7 19 3 28 11) #'<)")
   (obj "id" "output" "title" "Make some noise" "category" "Output" "description" "Printed output is captured separately from your returned value."
        "code" (format nil "(dolist (name '(Ada Grace Barbara))~%  (format t \"Hello, ~a!~%\" name))~%:done" "~a" "~%"))
   (obj "id" "fractions" "title" "Exactly right" "category" "Numbers" "description" "Common Lisp can keep fractions exact, without rounding them to decimals."
        "code" "(+ 1/2 1/3 1/6)")))
(defparameter *lessons*
  (list
   (obj "id" "expressions" "title" "Everything starts with an expression" "tag" "01 · The basics" "minutes" 2
        "text" "Write (+ 2 3), not 2 + 3. Parentheses group a function and its arguments. Expressions can nest: Lisp evaluates the inner ones first. Change a number below and run it."
        "code" "(* (+ 2 3) (- 10 4))")
   (obj "id" "quote" "title" "Code and data share a shape" "tag" "02 · Lists & quote" "minutes" 3
        "text" "A list normally means a function call. A quote tells Lisp to treat it as data instead. CAR takes its first item; CDR takes the rest. Try replacing CAR with CDR."
        "code" "(car '(red green blue))")
   (obj "id" "bindings" "title" "Give a value a name" "tag" "03 · Local thinking" "minutes" 3
        "text" "LET creates local bindings. Its body can refer to those names. LET* also lets each binding use the ones before it. Every run starts with a fresh environment."
        "code" (format nil "(let* ((price 80)~%       (discount (* price 1/4)))~%  (- price discount))"))
   (obj "id" "decisions" "title" "Let the program decide" "tag" "04 · Branching" "minutes" 3
        "text" "IF chooses between two expressions. COND checks several conditions in order. T is true, and NIL is false (and the empty list). Change the temperature and see which branch wins."
        "code" (format nil "(let ((temperature 24))~%  (cond ((< temperature 10) :cold)~%        ((< temperature 25) :comfortable)~%        (t :warm)))"))
   (obj "id" "lambda" "title" "Pass behavior as a value" "tag" "05 · Higher-order functions" "minutes" 4
        "text" "LAMBDA creates an anonymous function. MAPCAR applies one to every list item. The #' shorthand refers to a named function. Try changing the multiplication to addition."
        "code" "(mapcar (lambda (n) (* n 10)) '(1 2 3 4))")
   (obj "id" "reduce" "title" "Many values become one" "tag" "06 · Compose a pipeline" "minutes" 4
        "text" "FILTER selects values, MAPCAR transforms them, and REDUCE folds them into a single result. RANGE is a Lab helper with an exclusive upper bound. Build a pipeline one expression at a time."
        "code" "(reduce #'+ (filter #'oddp (range 1 10)))")))
(defparameter *challenges*
  (list
   (obj "id" "answer" "title" "A universal answer" "level" "Warm-up" "text" "Use an arithmetic expression to return the number 42." "target" "42" "hint" "Try multiplying two numbers." "code" "(* 6 1)")
   (obj "id" "squares" "title" "Square the list" "level" "Beginner" "text" "Transform (1 2 3 4 5) into a list of squares." "target" "(1 4 9 16 25)" "hint" "MAPCAR and a LAMBDA make a good pair." "code" "(mapcar (lambda (n) n) '(1 2 3 4 5))")
   (obj "id" "evens" "title" "Only the evens" "level" "Beginner" "text" "Keep the even numbers in the range from 1 through 10." "target" "(2 4 6 8 10)" "hint" "FILTER takes a predicate and a list. RANGE excludes its upper bound." "code" "(range 1 11)")
   (obj "id" "sum" "title" "One hundred tiny steps" "level" "Intermediate" "text" "Compute the sum of all integers from 1 through 100." "target" "5050" "hint" "REDUCE #'+ can sum a list." "code" "(reduce #'+ (range 1 10))")
   (obj "id" "words" "title" "Words in reverse" "level" "Beginner" "text" "Reverse the list (code is data)." "target" "(DATA IS CODE)" "hint" "Quote a list to use it as data." "code" "'(code is data)")
   (obj "id" "closure" "title" "Capture a multiplier" "level" "Intermediate" "text" "Use a local factor and a lambda to turn (2 4 6) into (10 20 30)." "target" "(10 20 30)" "hint" "A lambda can use names from the surrounding LET." "code" "(let ((factor 5)) (mapcar (lambda (x) x) '(2 4 6)))")))
(defun catalog-value (entry key) (cdr (assoc key entry :test #'string=)))
(hunchentoot:define-easy-handler (api-catalog :uri "/api/catalog") ()
  (require-method :get)
  (json-response (obj "examples" (coerce *examples* 'vector) "lessons" (coerce *lessons* 'vector)
                      "challenges" (coerce *challenges* 'vector) "primitives" (coerce (lisp-lab:primitive-names) 'vector))))
(hunchentoot:define-easy-handler (api-challenge :uri "/api/challenge") ()
  (require-method :post) (check-origin) (rate-limit "practice" 20 60)
  (let* ((id (hunchentoot:post-parameter "id"))
         (challenge (find id *challenges* :key (lambda (x) (catalog-value x "id")) :test #'equal)))
    (unless challenge (fail-request 404 "Challenge not found."))
    (let* ((result (run-expression (hunchentoot:post-parameter "expr")))
           (passed (string= (getf result :result) (catalog-value challenge "target"))))
      (json-response (append (result-json result)
                             (obj "passed" (if passed "yes" "no") "challengeId" id
                                  "feedback" (if passed "You got it. Try another challenge!" "Keep exploring — compare your result with the target.")))))))

(defun expression-tree (form)
  (if (consp form)
      (obj "kind" "list" "label" (format nil "( ~a · ~d items )"
                                         (if (lisp-lab::word-p (first form))
                                             (string-upcase (lisp-lab::word-name (first form))) "expression") (length form))
           "children" (coerce (mapcar #'expression-tree form) 'vector))
      (obj "kind" (cond ((stringp form) "string") ((numberp form) "number")
                        ((lisp-lab::word-p form) "symbol") (t "constant"))
           "label" (lisp-lab:render-value form))))
(hunchentoot:define-easy-handler (api-analyze :uri "/api/analyze") ()
  (require-method :post) (check-origin) (rate-limit "analysis" 20 60)
  (unless (take-rate "global-analysis" 120 60) (fail-request 429 "Analysis capacity reached. Try again shortly."))
  (let ((forms (lisp-lab:parse-source (source-check (hunchentoot:post-parameter "expr")))))
    (json-response (obj "forms" (coerce (mapcar #'expression-tree forms) 'vector)
                        "description" "Lists group expressions; leaves are literal values or symbols. Nothing is executed during inspection."))))

(hunchentoot:define-easy-handler (learn-page :uri "/learn") ()
  (require-method :get)
  (replace-text (render-template "learn.html") "{{LESSONS}}"
                (with-output-to-string (out)
                  (dolist (lesson *lessons*)
                    (format out "<article class='content-card'><span class='section-label'>~a</span><h2>~a</h2><p>~a</p><pre>~a</pre><a class='secondary-button' href='/#learn'>Try it in the playground ↗</a></article>"
                            (html-escape (catalog-value lesson "tag")) (html-escape (catalog-value lesson "title"))
                            (html-escape (catalog-value lesson "text")) (html-escape (catalog-value lesson "code")))))))
(hunchentoot:define-easy-handler (robots :uri "/robots.txt") ()
  (require-method :get) (setf (hunchentoot:content-type*) "text/plain; charset=utf-8")
  (format nil "User-agent: *~%Allow: /~%Disallow: /api/~%Disallow: /logout~%Disallow: /do-login~%Sitemap: ~a/sitemap.xml~%" *public-origin*))
(hunchentoot:define-easy-handler (sitemap :uri "/sitemap.xml") ()
  (require-method :get) (setf (hunchentoot:content-type*) "application/xml; charset=utf-8")
  (format nil "<?xml version='1.0' encoding='UTF-8'?><urlset xmlns='http://www.sitemaps.org/schemas/sitemap/0.9'><url><loc>~a/</loc></url><url><loc>~a/learn</loc></url></urlset>"
          (html-escape *public-origin*) (html-escape *public-origin*)))
