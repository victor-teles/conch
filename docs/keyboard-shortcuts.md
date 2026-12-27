# Keyboard shortcuts

Conch is built for the keyboard. Press `Cmd + K` on any row to see what else it can do.

## Launcher

| Shortcut                 | Action                                             |
| ------------------------ | -------------------------------------------------- |
| `Option + Shift + Space` | Open or close the launcher (change it in Settings) |
| `Up` / `Down`            | Move through the list                              |
| `Enter`                  | Ask, run the widget, or open the board             |
| `Tab`                    | Edit a widget's inputs before it runs              |
| `Cmd + K`                | Actions for the selected row                       |
| `Cmd + E`                | Open the SQL editor, with the SQL typed after `>`  |
| `Cmd + Y`                | Search past questions and SQL                      |
| `>` / `#` / `@`          | Run SQL, browse tables, switch connection          |
| `Cmd + ,`                | Settings                                           |
| `Esc`                    | Go back, clear the field, then close               |

## Answers

| Shortcut          | Action                            |
| ----------------- | --------------------------------- |
| `Enter`           | Refine the answer in place        |
| `Cmd + Enter`     | Ask a new question                |
| `Cmd + number`    | Switch between the answer's views |
| `Cmd + E`         | Show or hide the SQL              |
| `Cmd + Shift + E` | Open the SQL in the SQL editor    |
| `Cmd + C`         | Copy the SQL                      |
| `Cmd + S`         | Save as a widget                  |
| `Cmd + Shift + S` | Save as a widget with inputs      |
| `Esc`             | Stop a running answer             |

## SQL editor

Press `Cmd + E` in the launcher.

| Shortcut              | Action                                              |
| --------------------- | --------------------------------------------------- |
| `Cmd + Enter`         | Run the statement at the cursor, or the selection   |
| `Cmd + Shift + Enter` | Run every statement                                 |
| `Cmd + .`             | Stop                                                |
| `Cmd + 1` to `9`      | Show the result of that statement                   |
| `Cmd + S`             | Review and commit the open transaction              |
| `Cmd + Shift + F`     | Format the SQL                                      |
| `Tab` / `Enter`       | Take the suggestion                                 |
| `Esc`                 | Stop, or go back (twice when a transaction is open) |

## Table rows

Press `#`, choose a table, and press `Enter`.

| Shortcut              | Action                                     |
| --------------------- | ------------------------------------------ |
| Arrow keys            | Move between cells                         |
| `Enter`, or just type | Edit the cell                              |
| `Tab` / `Shift + Tab` | Keep the cell and move to the next or last |
| `Backspace`           | Set the cell to `NULL`                     |
| `Cmd + N`             | Add a row                                  |
| `Cmd + Backspace`     | Delete the row, or keep it after all       |
| `Cmd + Z`             | Undo                                       |
| `Cmd + S`             | Review every change and save               |
| `Cmd + F`             | Filter the rows                            |
| `Cmd + ]` / `Cmd + [` | Next or previous page                      |
| `Cmd + R`             | Reload                                     |
| `Cmd + C`             | Copy the cell                              |
| `Cmd + Shift + C`     | Copy the row as JSON                       |
| `Esc`                 | Go back (twice when changes are unsaved)   |

## Boards

| Shortcut                  | Action                                              |
| ------------------------- | --------------------------------------------------- |
| `Cmd + R`                 | Refresh every tile                                  |
| `Cmd + E`                 | Enter or leave edit mode                            |
| `Option + Left` / `Right` | Move the focused tile (edit mode)                   |
| `Option + Up` / `Down`    | Make the focused tile larger or smaller (edit mode) |
| `Esc`                     | Leave edit mode                                     |

## Apps (experimental)

| Shortcut          | Action                                                 |
| ----------------- | ------------------------------------------------------ |
| `Cmd + S`         | Review and save the app you just built (launcher)      |
| `Cmd + R`         | Run every source again                                 |
| `Cmd + E`         | Enter or leave edit mode (cards move like board tiles) |
| `Cmd + Shift + E` | Change the app with a prompt                           |
| `Esc`             | Discard a change in progress, or leave edit mode       |
