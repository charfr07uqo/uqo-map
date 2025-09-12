# kilocoderules.md

Rules for the project

## Guidelines

### Code Organization
- When developing helper functions, always consider placing them in a service or helper component to avoid cluttering the code of the page using it and to promote reusability in the future.
  - **Example**: Instead of adding logic directly in `Home.tsx`, create or extend a service like `services/useCaseService.ts` for shared functionality.
  - **Rationale**: This improves maintainability and reduces code duplication across components.
- Auxiliary functions should be grouped together in a component, not scattered throughout the file.
  - **Rationale**: This enhances code readability and organization by keeping related functions in one place.

### Search and Navigation
- When searching in the project, NEVER search at the root. Ignore the subfolders "node_modules" and "dist" as it is not code you should touch.
  - **Reason**: These folders contain dependencies and build artifacts that can clutter search results and are not part of the source code.
  - **Alternative**: Use targeted searches within `src/` or specific subdirectories (e.g., via VS Code's search with path filters).

### Language and Localization
- Code in English: All variable names, function names, and internal logic should be in English to maintain consistency with standard programming practices and libraries. Comments should be in French.
- UI Text in French: All labels, visible text, and user-facing strings in the application should be in French. For example, even if a variable is named "editor", display it as "éditeur" in the UI.
  - **Rationale**: This ensures the application is user-friendly for French-speaking users while keeping code accessible to developers.

### Code Quality
- Enforce TypeScript best practices: Always use strict typing, avoid `any`, and handle null/undefined with optional chaining or type guards.
  - **Example**: Use `interface User { name: string; }` instead of loose objects.
- For React components, separate logic from UI by using custom hooks for state management.
  - **Example**: Extract data fetching to `hooks/useUserData.ts`.
  - ALWAYS ask for permission before adding new node modules or third-party libraries.
  - AVOID AS MUCH AS POSSIBLE creating files over 800 lines of code. When finding a file over 1000 line of code, warn the user and suggest refactoring options.
  
  ### Documentation
- Add JSDoc comments for exported functions and complex logic to improve readability.
  - **Example**:
    ```typescript
    /**
     * Récupère les données utilisateur depuis Firebase.
     * @param userId - L'ID de l'utilisateur.
     * @returns Promise<User>
     */
    export const fetchUser = async (userId: string): Promise<User> => { ... };
    ```
- Each file with logic/functionality should have a brief comment (in French) at the top of the file that explains the reason this file exists and what it can do and how it is useful for the app.
  - **Example**:
    ```typescript
    /**
     * Fichier principal de l'application React.
     * Ce fichier définit le composant racine AppWithAuth qui gère l'authentification,
     * l'état global de l'application et le rendu des composants principaux.
     * Il intègre la logique de synchronisation, les préférences utilisateur,
     * et les modales pour une expérience utilisateur complète.
     */
    ```

### Version Control
- Use descriptive commit messages following the format: "type: description" (e.g., "feat: add user authentication").
- Avoid committing sensitive data; ensure `.env` files are in `.gitignore`.

### Testing and Validation
- DO NOT write unit tests unless asked for by the user explicitly.
- When creating unit tests or test files for temporary debug, put them in a temp folder. Remember, only make those unit tests it if the user approved.
- Run ESLint and Prettier before commits to enforce code style.
- **Logging Standards**: Never use `console.log`, `console.error`, `console.warn` directly. Always use the application's logging service for consistent logging across the application.
  - **Example**:
    ```typescript
    import { logInfo, logError, logWarn } from '../utils/loggingHelpers';
    import { SourceCategory } from '../types/logging';

    // ✅ Correct usage
    logInfo('[COMPONENT_NAME] Operation started', SourceCategory.UI, {
      data: { userId: '123', operation: 'sync' }
    });

    logError('[SERVICE_NAME] Failed to process data', SourceCategory.SERVICE, {
      data: { error: new Error('Network timeout'), userId: '123' }
    });

    // ❌ Incorrect - Never use console directly
    console.log('This is wrong');
    console.error('This is also wrong');
    ```
  - **Rationale**: The logging service provides structured logging, filtering, and integration with the admin logging panel.
- When asking the user for console.log output, provide relevant filters so that they can provide only the relevant log lines. The reason is that the console.log gets flooded as we have many console.log instructions. If more than one type of message is relevant, provide the regular expression to obtain them all. eg if ABC and DEF are relevant then provide /ABC|DEF/
- Do not waste time implementing data migration scripts when changing data structure. We are in development mode. Only warn the user if there are risks of functional breakage and maintain the "Master reset" function.

### Performance
- Optimize React renders using `React.memo` for components and memoization for expensive computations.
- When executing multiple command-line operations on similar files (such as deletions, moves, or copies), combine them into a single command where possible to improve efficiency. For example, instead of running 'del file1', 'del file2', 'del file3' separately, use 'del file1 file2 file3' in one command.

### Security
- Sanitize user inputs, especially in Firebase operations.
- Follow Firebase security rules best practices.

### Accessibility
- Ensure components are accessible by adding ARIA labels and semantic HTML where needed.

## Enforcement
- Use tools like ESLint and Prettier for automated checks.
- Conduct code reviews to verify adherence to these rules.
- Propose updates to this file via team discussions or GitHub issues.

Last updated: 2025-09-10