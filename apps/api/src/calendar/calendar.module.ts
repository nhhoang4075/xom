import { Module } from "@nestjs/common";
import { CalendarController } from "#src/calendar/calendar.controller.ts";

@Module({ controllers: [CalendarController] })
export class CalendarModule {}
