<?php

/**
 * -------------------------------------------------------------------------
 * opencitaseg plugin for GLPI
 * -------------------------------------------------------------------------
 *
 * LICENSE
 *
 * This file is part of opencitaseg.
 *
 * opencitaseg is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or
 * any later version.
 *
 * opencitaseg is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with opencitaseg. If not, see <http://www.gnu.org/licenses/>.
 * -------------------------------------------------------------------------
 * @copyright Copyright (C) 2013-2026 by opencitaseg plugin team.
 * @license   GPLv2 https://www.gnu.org/licenses/gpl-2.0.html
 * @link      https://github.com/Open-SA/opencitaseg
 * -------------------------------------------------------------------------
 */

namespace GlpiPlugin\Opencitaseg;

use CommonDBTM;
use CommonITILTask;
use ITILFollowup;

/**
 * Internal link table mapping a new follow-up (source) to the follow-up it
 * quotes (target).
 *
 * This class is intentionally never exposed through a route, search option or
 * front/ajax controller. Rows are written only as a side effect of the
 * `item_add` hook, after GLPI core has already authorised the follow-up
 * creation and the plugin has verified `canViewItem()` on the quoted target
 * (see plugin_opencitaseg_item_add() in hook.php). For that reason it defines
 * no canView()/canCreate() rights on purpose: there is no stateless path from
 * which an unauthorised write or read could originate.
 */
class Cite extends CommonDBTM
{
    public const QUOTABLE_TYPES = [
        'ITILFollowup',
        'TicketTask',
        'ChangeTask',
        'ProblemTask',
    ];

    public static function getTable($classname = null)
    {
        return 'glpi_plugin_opencitaseg_cites';
    }

    public static function getTypeName($nb = 0)
    {
        return _n('Follow-up quote', 'Follow-up quotes', $nb, 'opencitaseg');
    }

    /**
     * Si el contenido de una respuesta tiene algo propio ademas de las citas
     * del plugin: texto o una imagen. Una respuesta que es solo la cita no
     * aporta nada y ademas dispara la notificacion al autor citado (#48).
     */
    public static function hasOwnContent(string $html): bool
    {
        if (trim($html) === '') {
            return false;
        }

        $doc     = new \DOMDocument();
        $errores = libxml_use_internal_errors(true);
        $doc->loadHTML('<?xml encoding="UTF-8"><body>' . $html . '</body>');
        libxml_clear_errors();
        libxml_use_internal_errors($errores);

        $citas = (new \DOMXPath($doc))->query(
            '//blockquote[contains(concat(" ", normalize-space(@class), " "), " opencitaseg-quote ")]',
        );
        foreach ($citas ?: [] as $cita) {
            $cita->parentNode?->removeChild($cita);
        }

        $body = $doc->getElementsByTagName('body')->item(0);
        if (! $body instanceof \DOMElement) {
            return false;
        }

        if ($body->getElementsByTagName('img')->length > 0) {
            return true;
        }

        return trim(str_replace("\u{00A0}", ' ', $body->textContent)) !== '';
    }

    /**
     * Carga un objeto citable y devuelve, normalizados, los datos que el resto
     * del plugin necesita.
     *
     * Existe porque los seguimientos y las tareas guardan el objeto ITIL padre
     * de forma distinta: ITILFollowup usa itemtype/items_id, mientras que las
     * tareas usan una columna propia (tickets_id, changes_id, problems_id).
     *
     * @return array{item: CommonDBTM, parent_itemtype: string, parent_id: int, is_private: bool}|null
     */
    public static function loadQuotable(string $itemtype, int $items_id): ?array
    {
        if (! in_array($itemtype, self::QUOTABLE_TYPES, true)) {
            return null;
        }

        $item = getItemForItemtype($itemtype);
        if (! $item instanceof CommonDBTM || ! $item->getFromDB($items_id)) {
            return null;
        }

        $parent = self::parentOf($item, $item->fields);
        if ($parent === null) {
            return null;
        }

        [$parentType, $parentId] = $parent;

        return [
            'item'            => $item,
            'parent_itemtype' => $parentType,
            'parent_id'       => $parentId,
            'is_private'      => (bool) ($item->fields['is_private'] ?? false),
        ];
    }

    /**
     * Objeto ITIL padre de un seguimiento o una tarea, como [itemtype, id].
     *
     * $data son los campos de donde leerlo: $item->fields para un item ya
     * guardado, o el input de un alta, que todavia no tiene fields.
     *
     * ITILFollowup guarda el padre en itemtype/items_id; las tareas, en una
     * columna propia (tickets_id, changes_id, problems_id). En GLPI 10 las
     * tareas no exponen $items_id como propiedad estatica, asi que la columna
     * se deriva del itemtype, que es lo que hace el core (ver CommonITILTask).
     *
     * @param array<string, mixed> $data
     *
     * @return array{0: string, 1: int}|null
     */
    public static function parentOf(CommonDBTM $item, array $data): ?array
    {
        if ($item instanceof ITILFollowup) {
            $parentType = (string) ($data['itemtype'] ?? '');
            $parentId   = (int) ($data['items_id'] ?? 0);
        } elseif ($item instanceof CommonITILTask) {
            $parentType = $item->getItilObjectItemType();
            $parentId   = (int) ($data[getForeignKeyFieldForItemType($parentType)] ?? 0);
        } else {
            return null;
        }

        if ($parentType === '' || $parentId <= 0) {
            return null;
        }

        return [$parentType, $parentId];
    }
}
